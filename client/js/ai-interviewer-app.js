// Basic client-side AI interviewer

const ui = {
	video: document.getElementById('videoEl'),
	start: document.getElementById('startBtn'),
	stop: document.getElementById('stopBtn'),
	pause: document.getElementById('pauseBtn'),
	next: document.getElementById('nextBtn'),
	question: document.getElementById('questionText'),
	transcript: document.getElementById('transcript'),
	feedbackList: document.getElementById('feedbackList'),
	summary: document.getElementById('summary'),
	metricsSummary: document.getElementById('metricsSummary'),
	metricsList: document.getElementById('metricsList'),
	copySummaryBtn: document.getElementById('copySummaryBtn'),
	exportJsonBtn: document.getElementById('exportJsonBtn'),
	compatWarning: document.getElementById('compatWarning'),
	settingsBtn: document.getElementById('settingsBtn'),
	settingsModal: document.getElementById('settingsModal'),
	closeSettings: document.getElementById('closeSettings'),
	apiKeyInput: document.getElementById('apiKeyInput'),
	modelSelect: document.getElementById('modelSelect'),
	saveSettings: document.getElementById('saveSettings'),
	clearKeyBtn: document.getElementById('clearKeyBtn'),
	companyInput: document.getElementById('companyInput'),
	topicsInput: document.getElementById('topicsInput'),
	difficultySelect: document.getElementById('difficultySelect'),
	micStatus: document.getElementById('micStatus'),
	errorBox: document.getElementById('errorBox'),
	playbackVideo: document.getElementById('playbackVideo'),
	downloadLink: document.getElementById('downloadLink'),
	recordingStatus: document.getElementById('recordingStatus'),
	timelineList: document.getElementById('timelineList'),
};

const state = {
	mediaStream: null,
	recognition: null,
	isRecognizing: false,
	shouldAutoRestart: true,
	currentQuestionIndex: 0,
	questions: window.DEFAULT_QUESTIONS || [],
	answers: [],
	feedback: [],
	apiKey: localStorage.getItem('OPENAI_API_KEY') || '',
	model: localStorage.getItem('OPENAI_MODEL') || 'gpt-4o-mini',
	company: localStorage.getItem('TARGET_COMPANY') || '',
	topics: (localStorage.getItem('TARGET_TOPICS') || ''), // comma-separated
	difficulty: localStorage.getItem('TARGET_DIFFICULTY') || 'auto',
	restartTimer: null,
	// Recording
	recorder: null,
	recordChunks: [],
	recordStartTs: null,
	timeline: [], // { qIndex, question, timeSec }
	metrics: null, // computed performance metrics
};

// Populate settings
ui.apiKeyInput.value = state.apiKey;
ui.modelSelect.value = state.model;
if (ui.companyInput) ui.companyInput.value = state.company;
if (ui.topicsInput) ui.topicsInput.value = state.topics;
if (ui.difficultySelect) ui.difficultySelect.value = state.difficulty;

function setStatus(text) {
	if (ui.micStatus) ui.micStatus.textContent = text;
}
function setError(text) {
	if (ui.errorBox) ui.errorBox.textContent = text || '';
}
function setRecordingStatus(text) {
	if (ui.recordingStatus) ui.recordingStatus.textContent = text;
}

// Modal controls (Bootstrap: d-none + d-flex for overlay centering)
function showSettingsModal() {
	ui.settingsModal.classList.remove('d-none');
	ui.settingsModal.classList.add('d-flex');
}
function hideSettingsModal() {
	ui.settingsModal.classList.add('d-none');
	ui.settingsModal.classList.remove('d-flex');
}
ui.settingsBtn.addEventListener('click', showSettingsModal);
ui.closeSettings.addEventListener('click', hideSettingsModal);
ui.clearKeyBtn.addEventListener('click', () => { localStorage.removeItem('OPENAI_API_KEY'); ui.apiKeyInput.value = ''; state.apiKey = ''; });
ui.saveSettings.addEventListener('click', () => {
	state.apiKey = ui.apiKeyInput.value.trim();
	state.model = ui.modelSelect.value;
    state.company = (ui.companyInput?.value || '').trim();
    state.topics = (ui.topicsInput?.value || '').trim();
    state.difficulty = ui.difficultySelect?.value || 'auto';
	if (state.apiKey) localStorage.setItem('OPENAI_API_KEY', state.apiKey);
	localStorage.setItem('OPENAI_MODEL', state.model);
    localStorage.setItem('TARGET_COMPANY', state.company);
    localStorage.setItem('TARGET_TOPICS', state.topics);
    localStorage.setItem('TARGET_DIFFICULTY', state.difficulty);
	hideSettingsModal();
});

// Media setup
async function initMedia() {
	try {
		const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
		ui.video.srcObject = stream;
		state.mediaStream = stream;
		setupRecorder();
	} catch (err) {
		setError('Failed to access camera/microphone. Please allow permissions.');
		console.error(err);
	}
}

function setupRecorder() {
	if (!state.mediaStream) return;
	try {
		state.recordChunks = [];
		// Try different MIME types for better compatibility
		const mimeTypes = [
			'video/webm;codecs=vp8,opus',
			'video/webm;codecs=vp9,opus', 
			'video/webm',
			'video/mp4'
		];
		let selectedMimeType = null;
		for (const mimeType of mimeTypes) {
			if (MediaRecorder.isTypeSupported(mimeType)) {
				selectedMimeType = mimeType;
				break;
			}
		}
		if (!selectedMimeType) {
			throw new Error('No supported MIME type found');
		}
		console.log('Using MIME type:', selectedMimeType);
		
		state.recorder = new MediaRecorder(state.mediaStream, { mimeType: selectedMimeType });
		state.recorder.ondataavailable = (e) => { 
			if (e.data && e.data.size > 0) {
				state.recordChunks.push(e.data);
				console.log('Recorded chunk:', e.data.size, 'bytes');
			}
		};
		state.recorder.onstart = () => { 
			setRecordingStatus('Recording...'); 
			state.recordStartTs = performance.now();
			console.log('Recording started');
		};
		state.recorder.onstop = () => {
			setRecordingStatus('Processing...');
			console.log('Recording stopped, chunks:', state.recordChunks.length);
			
			if (state.recordChunks.length === 0) {
				setRecordingStatus('No recording data');
				return;
			}
			
			try {
				const blob = new Blob(state.recordChunks, { type: selectedMimeType });
				console.log('Created blob:', blob.size, 'bytes, type:', blob.type);
				
				// Clean up old URL if exists
				if (ui.playbackVideo.src && ui.playbackVideo.src.startsWith('blob:')) {
					URL.revokeObjectURL(ui.playbackVideo.src);
				}
				
				const url = URL.createObjectURL(blob);
				console.log('Created blob URL:', url);
				
				if (ui.playbackVideo) {
					ui.playbackVideo.src = url;
					ui.playbackVideo.load(); // Force reload
					ui.playbackVideo.onloadedmetadata = () => {
						console.log('Video metadata loaded, duration:', ui.playbackVideo.duration);
						setRecordingStatus('Ready to play');
					};
					ui.playbackVideo.onerror = (e) => {
						console.error('Video playback error:', e);
						setRecordingStatus('Playback error');
					};
				}
				
				if (ui.downloadLink) {
					ui.downloadLink.href = url;
					ui.downloadLink.download = `interview-${new Date().toISOString().slice(0,19).replace(/:/g,'-')}.webm`;
				}
			} catch (e) {
				console.error('Failed to create blob:', e);
				setRecordingStatus('Failed to process recording');
			}
		};
		state.recorder.onerror = (e) => {
			console.error('MediaRecorder error:', e);
			setRecordingStatus('Recording error');
		};
	} catch (e) {
		console.warn('MediaRecorder not available:', e);
		setRecordingStatus('Recording unavailable');
	}
}

function startRecording() {
	try {
		if (state.recorder && state.recorder.state !== 'recording') {
			state.recordChunks = [];
			state.recorder.start(1000);
		}
	} catch (e) {
		console.warn('Failed to start recording', e);
	}
}

function stopRecording() {
	try {
		if (state.recorder && state.recorder.state !== 'inactive') {
			state.recorder.stop();
		}
	} catch (e) {
		console.warn('Failed to stop recording', e);
	}
}

function markTimeline(questionIndex) {
	if (state.recordStartTs == null) return;
	const elapsedMs = performance.now() - state.recordStartTs;
	const timeSec = Math.max(0, Math.round(elapsedMs / 1000));
	const entry = { qIndex: questionIndex, question: state.questions[questionIndex], timeSec };
	state.timeline.push(entry);
	if (ui.timelineList) {
		const li = document.createElement('li');
		li.className = 'text-muted small';
		li.innerHTML = `<button type="button" class="btn btn-link btn-sm p-0 align-baseline" data-seek="${timeSec}">[${timeSec}s]</button> Q${questionIndex + 1}: ${entry.question}`;
		ui.timelineList.appendChild(li);
		li.querySelector('button')?.addEventListener('click', (e) => {
			const sec = Number(e.currentTarget.getAttribute('data-seek')) || 0;
			if (ui.playbackVideo) { ui.playbackVideo.currentTime = sec; ui.playbackVideo.play(); }
		});
	}
}

// Speech recognition setup (Web Speech API)
function createRecognition() {
	const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
	if (!SpeechRecognition) {
		ui.compatWarning.classList.remove('d-none');
		setError('Web Speech API not supported. Try Chrome on desktop.');
		return null;
	}
	const recognition = new SpeechRecognition();
	recognition.lang = 'en-US';
	recognition.interimResults = true;
	recognition.continuous = true;
	return recognition;
}

function wireRecognitionHandlers() {
	if (!state.recognition) return;
	let finalText = '';
	state.recognition.onstart = () => {
		state.isRecognizing = true;
		setStatus('Mic: listening...');
	};
	state.recognition.onresult = (event) => {
		let interim = '';
		for (let i = event.resultIndex; i < event.results.length; i++) {
			const res = event.results[i];
			if (res.isFinal) finalText += res[0].transcript + ' ';
			else interim += res[0].transcript;
		}
		ui.transcript.textContent = (finalText + '\n' + interim).trim();
	};
	state.recognition.onerror = (e) => {
		console.warn('recognition error', e);
		setError(e?.error ? `Speech error: ${e.error}` : 'Speech error');
		setStatus('Mic: error');
		if (['no-speech', 'network', 'audio-capture', 'aborted'].includes(e?.error)) {
			queueRestart();
		}
	};
	state.recognition.onend = () => {
		state.isRecognizing = false;
		setStatus('Mic: idle');
		if (state.shouldAutoRestart) queueRestart();
	};
}

function queueRestart() {
	if (state.restartTimer || state.isRecognizing === true) return;
	state.restartTimer = setTimeout(() => {
		state.restartTimer = null;
		startRecognition();
	}, 600);
}

function startRecognition() {
	if (!state.recognition) state.recognition = createRecognition();
	if (!state.recognition) return;
	try {
		ui.transcript.textContent = '';
		setError('');
		wireRecognitionHandlers();
		state.recognition.start();
	} catch (e) {
		console.warn('recognition start failed', e);
		setError('Unable to start speech recognition. Ensure mic permission and try Chrome.');
	}
}

function stopRecognition() {
	state.shouldAutoRestart = false;
	if (state.recognition) {
		try { state.recognition.stop(); } catch {}
	}
	if (state.restartTimer) { clearTimeout(state.restartTimer); state.restartTimer = null; }
}

// Interview flow
function showQuestion() {
	ui.question.textContent = state.questions[state.currentQuestionIndex] || '—';
}

async function generateQuestionsIfNeeded() {
    const wantTailored = (state.company && state.company.length > 0) || (state.topics && state.topics.length > 0) || (state.difficulty && state.difficulty !== 'auto');
    if (!wantTailored) return; // keep defaults
    const topicsArr = (state.topics || '').split(',').map(s => s.trim()).filter(Boolean);
    const basePrompt = `Create 10 concise interview questions strictly LIMITED to the provided topics.\n\nRequirements:\n- Under 120 characters each\n- Spoken-interview friendly\n- COVER EVERY TOPIC: include at least 1 question per topic\n- Stay ON-TOPIC; do NOT introduce topics not listed\n- If a company is provided, tailor wording/context accordingly\n- Difficulty should reflect: ${state.difficulty || 'auto'}\n\nCompany: ${state.company || 'general'}\nTopics (comma-separated): ${topicsArr.join(', ') || 'general'}\n\nReturn ONLY a JSON array of strings (no prose).`;
    try {
        if (state.apiKey) {
            const resp = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${state.apiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: state.model,
                    messages: [
                        { role: 'system', content: 'You are a helpful assistant that outputs strict JSON only when asked.' },
                        { role: 'user', content: basePrompt }
                    ],
                    temperature: 0.4,
                    max_tokens: 400
                })
            });
            const data = await resp.json();
            const text = data.choices?.[0]?.message?.content?.trim() || '';
            let arr = null;
            try { arr = JSON.parse(text); } catch {}
            if (Array.isArray(arr) && arr.length > 0) {
                state.questions = arr.slice(0, 10).map(x => String(x));
                return;
            }
            // fallback: parse bracketed JSON substring
            const match = text.match(/\[[\s\S]*\]/);
            if (match) {
                try {
                    const maybe = JSON.parse(match[0]);
                    if (Array.isArray(maybe) && maybe.length > 0) {
                        state.questions = maybe.slice(0, 10).map(x => String(x));
                        return;
                    }
                } catch {}
            }
        }
    } catch (e) {
        console.warn('Question generation failed, using fallback.', e);
    }
    // Local fallback generator
    const topics = topicsArr;
    const pool = [];
    const push = (q) => { if (pool.length < 20) pool.push(q); };
    const difficulty = (state.difficulty || 'auto').toLowerCase();
    const company = state.company || '';

    // Ensure at least one per topic using generic templates
    topics.forEach(topic => {
        const t = topic.trim();
        if (!t) return;
        switch (difficulty) {
            case 'easy':
                push(`Basics of ${t}: what should a beginner know?`);
                push(`Explain ${t} in simple terms with an example.`);
                break;
            case 'hard':
                push(`Deep dive: trade-offs and pitfalls in ${t}.`);
                push(`How do you scale ${t} in production?`);
                break;
            default:
                push(`Key concepts in ${t} and when to use them.`);
                push(`Describe a project where you applied ${t}.`);
        }
    });

    // Company-tailored opener if provided
    if (company) push(`Why ${company}? How do your skills align with our work?`);

    // Fill remaining with cross-topic prompts
    const fillers = [
        'What trade-offs would you make among your listed topics?',
        'How do you keep up with best practices for your topics?',
        'Walk me through debugging a tough issue in one topic you listed.',
        'How would you evaluate success when using these topics in a project?'
    ];
    fillers.forEach(q => push(q));

    // If still short or no topics provided, use defaults as last resort
    if (pool.length < 10) {
        [
            'Tell me about yourself.',
            'What are your strengths for this role?',
            'Describe a challenging project and your role.',
            'How do you handle tight deadlines?',
            'Tell me about a time you led a team.',
            'How do you handle feedback or criticism?',
            'Why do you want this role?',
            'Where do you see yourself in 3 years?',
            'Do you have any questions for us?'
        ].forEach(q => push(q));
    }
    // De-duplicate and trim to 10
    const deduped = Array.from(new Set(pool.map(s => s.trim()))).filter(Boolean);
    state.questions = deduped.slice(0, 10);
}

async function evaluateAnswer(question, answerText) {
	if (!state.apiKey) return { feedback: 'No API key set. Skipping AI feedback.', strengths: [], improvements: [] };
	const prompt = `You are an interview coach. Evaluate the candidate's answer briefly (3 bullets): tone, clarity, confidence. Then give 1 strength and 1 improvement.\n\nQuestion: ${question}\nAnswer: ${answerText}`;
	try {
		const resp = await fetch('https://api.openai.com/v1/chat/completions', {
			method: 'POST',
			headers: {
				'Authorization': `Bearer ${state.apiKey}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				model: state.model,
				messages: [
					{ role: 'system', content: 'You are a concise interview coach.' },
					{ role: 'user', content: prompt }
				],
				temperature: 0.4,
				max_tokens: 220
			})
		});
		const data = await resp.json();
		const text = data.choices?.[0]?.message?.content?.trim() || 'No feedback.';
		return { feedback: text };
	} catch (e) {
		console.error(e);
		return { feedback: 'Error getting feedback.' };
	}
}

function pushFeedback(index, text) {
	const li = document.createElement('li');
	li.className = 'ai-feedback-item rounded border p-3 mb-2 small';
	li.innerText = `Q${index + 1}: ${text}`;
	ui.feedbackList.appendChild(li);
}

function computeSummary() {
	const total = state.answers.length;
	const withText = state.answers.filter(Boolean).length;
	const summary = [
		`Answered ${withText}/${total} questions.`,
		`Great job practicing! Review feedback above for strengths and areas to improve.`
	].join('\n');
	ui.summary.textContent = summary;
}

// ---- Performance Metrics ----
function countWords(text) {
    if (!text) return 0;
    return (text.trim().match(/\b\w+\b/g) || []).length;
}

function computeMetrics() {
    // Build per-question time ranges using the timeline markers
    const markers = state.timeline.slice().sort((a, b) => a.qIndex - b.qIndex);
    const answers = state.answers;
    const perQuestion = [];

    for (let i = 0; i < answers.length; i++) {
        const start = markers.find(m => m.qIndex === i)?.timeSec ?? (i === 0 ? 0 : null);
        const end = markers.find(m => m.qIndex === i + 1)?.timeSec; // next question marker
        // If no end (last question), estimate using playback duration if available, else last marker
        let endSec = end;
        if (endSec == null) {
            if (ui.playbackVideo && !isNaN(ui.playbackVideo.duration) && isFinite(ui.playbackVideo.duration)) {
                endSec = Math.round(ui.playbackVideo.duration);
            } else if (markers.length > 0) {
                endSec = markers[markers.length - 1].timeSec;
            } else {
                endSec = 0;
            }
        }
        const startSec = start ?? 0;
        const durationSec = Math.max(0, (endSec - startSec));
        const words = countWords(answers[i] || '');
        const wpm = durationSec > 0 ? Math.round(words / (durationSec / 60)) : 0;
        perQuestion.push({ index: i + 1, durationSec, words, wpm });
    }

    const totals = perQuestion.reduce((acc, q) => {
        acc.durationSec += q.durationSec;
        acc.words += q.words;
        return acc;
    }, { durationSec: 0, words: 0 });
    const avgWpm = totals.durationSec > 0 ? Math.round(totals.words / (totals.durationSec / 60)) : 0;

    state.metrics = { perQuestion, totals: { ...totals, avgWpm } };
}

function renderMetrics() {
    if (!ui.metricsList || !ui.metricsSummary) return;
    ui.metricsList.innerHTML = '';
    const m = state.metrics;
    if (!m) { ui.metricsSummary.textContent = 'No metrics yet.'; return; }
    ui.metricsSummary.textContent = `Total time: ${m.totals.durationSec}s • Total words: ${m.totals.words} • Avg WPM: ${m.totals.avgWpm}`;
    m.perQuestion.forEach(q => {
        const li = document.createElement('li');
        li.className = 'text-muted small';
        li.textContent = `Q${q.index}: ${q.durationSec}s, ${q.words} words, ${q.wpm} WPM`;
        ui.metricsList.appendChild(li);
    });
}

async function completeQuestion() {
	stopRecognition();
	const answerText = ui.transcript.textContent.trim();
	state.answers[state.currentQuestionIndex] = answerText;
	const question = state.questions[state.currentQuestionIndex];
	const evalRes = await evaluateAnswer(question, answerText);
	state.feedback[state.currentQuestionIndex] = evalRes.feedback;
	pushFeedback(state.currentQuestionIndex, evalRes.feedback);
	if (state.currentQuestionIndex < state.questions.length - 1) {
		state.currentQuestionIndex += 1;
		showQuestion();
		markTimeline(state.currentQuestionIndex);
		state.shouldAutoRestart = true;
		startRecognition();
	} else {
		showQuestion();
		computeSummary();
		computeMetrics();
		renderMetrics();
		stopRecording();
	}
}

// Button events
ui.start.addEventListener('click', async () => {
    await generateQuestionsIfNeeded();
    showQuestion();
    state.shouldAutoRestart = true;
    startRecognition();
    if (!state.mediaStream) initMedia();
    state.currentQuestionIndex = 0;
    state.answers = [];
    state.feedback = [];
    state.timeline = [];
    state.metrics = null;
    ui.timelineList.innerHTML = '';
    ui.feedbackList.innerHTML = '';
    ui.summary.textContent = '';
    if (ui.metricsList) ui.metricsList.innerHTML = '';
    if (ui.metricsSummary) ui.metricsSummary.textContent = '';
    // Start recording after media stream is ready
    setTimeout(() => { if (state.mediaStream) { setupRecorder(); startRecording(); markTimeline(0); } }, 400);
});

ui.stop.addEventListener('click', () => {
	stopRecognition();
	stopRecording();
	if (state.mediaStream) {
		state.mediaStream.getTracks().forEach(t => t.stop());
		state.mediaStream = null;
	}
});

ui.pause.addEventListener('click', () => {
	if (state.isRecognizing) {
		stopRecognition();
		setStatus('Mic: paused');
	} else {
		state.shouldAutoRestart = true;
		startRecognition();
	}
});

ui.next.addEventListener('click', completeQuestion);

// Export / Copy actions
if (ui.copySummaryBtn) {
    ui.copySummaryBtn.addEventListener('click', async () => {
        try {
            const lines = [];
            lines.push(ui.summary?.textContent || '');
            if (state.metrics) {
                lines.push(`\nMetrics: Total ${state.metrics.totals.durationSec}s, ${state.metrics.totals.words} words, Avg ${state.metrics.totals.avgWpm} WPM`);
                state.metrics.perQuestion.forEach(q => lines.push(`Q${q.index}: ${q.durationSec}s, ${q.words} words, ${q.wpm} WPM`));
            }
            const text = lines.filter(Boolean).join('\n');
            await navigator.clipboard.writeText(text);
            setStatus('Summary copied');
            setTimeout(() => setStatus('Mic: idle'), 1200);
        } catch (e) {
            setError('Failed to copy summary');
        }
    });
}

if (ui.exportJsonBtn) {
    ui.exportJsonBtn.addEventListener('click', () => {
        try {
            const payload = {
                timestamp: new Date().toISOString(),
                questions: state.questions,
                answers: state.answers,
                feedback: state.feedback,
                timeline: state.timeline,
                metrics: state.metrics,
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `interview-results-${new Date().toISOString().slice(0,19).replace(/:/g,'-')}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            setError('Failed to export JSON');
        }
    });
}

// Initialize
showQuestion();
initMedia();
