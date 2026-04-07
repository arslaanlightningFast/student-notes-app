const express = require('express');
const crypto = require('crypto');

const router = express.Router();
const sessions = new Map();

const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

function mdToHtml(s) {
  if (!s) return '';
  return String(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br/>');
}

function stripMd(s) {
  return String(s || '').replace(/\*\*/g, '');
}

/** Fallback when no OPENAI_API_KEY — still gives scores + “correctness” heuristics */
const FALLBACK_QUESTIONS = {
  mixed: [
    'What is the difference between `let`, `const`, and `var` in JavaScript? When would you use each?',
    'Explain what **HTTP** is and what happens when you type a URL in the browser.',
    'What is **Git** used for in a team project? Name two common commands.',
    'What is the **DOM**? How can JavaScript change what appears on a web page?',
    'Describe how you would **debug** a page that does not load a stylesheet.'
  ],
  web: [
    'What is the purpose of **HTML**, **CSS**, and **JavaScript** in a web page? Give one sentence each.',
    'What is a **responsive** layout? Name one CSS technique used for responsiveness.',
    'Explain **client-side** vs **server-side** in simple terms with an example.',
    'What is **CORS** (at a high level) and when might you see a CORS error?',
    'What is **accessibility (a11y)** and one thing you can do to improve it?'
  ],
  programming: [
    'What is a **variable**? Give an example in any language you know.',
    'What is an **if / else** statement used for? Give a tiny example.',
    'What is a **loop**? Name two kinds of loops and when you might use them.',
    'What is a **function**? Why do programmers split code into functions?',
    'What is **debugging**? List two techniques you use when code fails.'
  ]
};

function pickFallbackQuestion(topic, index) {
  const pool = FALLBACK_QUESTIONS[topic] || FALLBACK_QUESTIONS.mixed;
  return pool[index % pool.length];
}

function fallbackEvaluate(question, answer, questionNumber, maxRounds) {
  const t = (answer || '').trim();
  const len = t.length;
  let score = 25;
  if (len > 40) score += 15;
  if (len > 120) score += 15;
  if (len > 250) score += 10;
  if (/\b(because|example|function|variable|http|html|css|javascript|git|loop|if|else|return|class|object|array)\b/i.test(t)) {
    score += 25;
  }
  if (/\b(wrong|don't know|idk|nothing)\b/i.test(t) && len < 30) score -= 15;
  score = Math.max(0, Math.min(100, Math.round(score)));

  let verdict = 'incorrect';
  if (score >= 72) verdict = 'correct';
  else if (score >= 42) verdict = 'partially_correct';

  let feedback = '';
  if (verdict === 'correct') {
    feedback =
      'Your answer shows reasonable understanding for this mock mode. With a real AI key, feedback would be more precise. Keep using specific terms and short examples.';
  } else if (verdict === 'partially_correct') {
    feedback =
      'You have some right ideas. Expand with a concrete example and key technical terms. In full AI mode, you would get line-by-line guidance.';
  } else {
    feedback =
      'The answer seems too short or off-topic. Try defining the main idea first, then add one example. Add `OPENAI_API_KEY` for smarter grading.';
  }

  const hasNext = questionNumber < maxRounds;
  const next_question = hasNext ? pickFallbackQuestion('mixed', questionNumber) : null;

  return {
    verdict,
    score,
    feedback,
    next_question
  };
}

async function openaiJson(messages, maxTokens = 900) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('NO_KEY');

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.35,
      max_tokens: maxTokens,
      messages
    })
  });

  const data = await res.json();
  if (!res.ok) {
    const err = data.error?.message || res.statusText;
    throw new Error(err);
  }
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('Empty AI response');
  return text;
}

function parseJsonLoose(text) {
  let t = text.trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '');
  }
  return JSON.parse(t);
}

async function generateFirstQuestion(topic) {
  const prompt = `Topic focus: ${topic} (one of: mixed, web, programming — adapt questions accordingly).

Generate ONE clear interview question for a student (programming / web development). 
Keep it fair for undergrad level. No trick questions.

Respond with ONLY valid JSON:
{"question":"..."}`;

  const raw = await openaiJson(
    [
      { role: 'system', content: 'You output only valid JSON. No markdown outside JSON.' },
      { role: 'user', content: prompt }
    ],
    500
  );
  const j = parseJsonLoose(raw);
  if (!j.question || typeof j.question !== 'string') throw new Error('Bad question JSON');
  return j.question.trim();
}

async function evaluateAnswerAI(session, questionText, answer) {
  const { questionNumber, maxRounds, topic } = session;
  const isLastQuestion = questionNumber >= maxRounds;

  const prompt = `You are a technical interviewer. Grade the student's answer.

Topic focus: ${topic}
Current question number: ${questionNumber} of ${maxRounds}
${isLastQuestion ? 'This is the FINAL question — after feedback, set next_question to null (empty string or null).' : 'After feedback, you MUST provide one new interview question in next_question.'}

Question asked:
${questionText}

Student's answer:
${answer}

Respond with ONLY valid JSON:
{
  "verdict": "correct" | "partially_correct" | "incorrect",
  "score": <integer 0-100>,
  "feedback": "<2-5 sentences: what was right/wrong, be specific>",
  "next_question": ${isLastQuestion ? 'null' : '"<single new question string>"'}
}

Rules:
- verdict "correct": solid understanding; minor omissions OK.
- verdict "partially_correct": some correct points but gaps or confusion.
- verdict "incorrect": mostly wrong, irrelevant, or "I don't know" with no substance.
- Score must match verdict bands: correct usually 75-100, partial 40-74, incorrect 0-39.
- next_question: ${isLastQuestion ? 'Must be null.' : 'A different question, not a repeat of the previous one.'}`;

  const raw = await openaiJson(
    [
      {
        role: 'system',
        content: 'You output only valid JSON. Be fair and educational. No markdown inside string values except plain text.'
      },
      { role: 'user', content: prompt }
    ],
    900
  );

  const j = parseJsonLoose(raw);
  const verdict = ['correct', 'partially_correct', 'incorrect'].includes(j.verdict) ? j.verdict : 'partially_correct';
  let score = Number(j.score);
  if (Number.isNaN(score)) score = 50;
  score = Math.max(0, Math.min(100, Math.round(score)));

  let nextQ = j.next_question;
  if (isLastQuestion) nextQ = null;
  else if (nextQ === undefined || nextQ === '') {
    nextQ = pickFallbackQuestion(topic, questionNumber);
  } else if (typeof nextQ === 'string') {
    nextQ = nextQ.trim();
  }

  return {
    verdict,
    score,
    feedback: String(j.feedback || 'Good effort. Keep practicing.').trim(),
    next_question: nextQ
  };
}

function buildSummary(session) {
  const scores = session.scores || [];
  const verdicts = session.verdicts || [];
  const n = scores.length;
  const avg = n ? Math.round(scores.reduce((a, b) => a + b, 0) / n) : 0;

  const counts = { correct: 0, partially_correct: 0, incorrect: 0 };
  verdicts.forEach((v) => {
    if (counts[v] !== undefined) counts[v]++;
  });

  const strengths = [];
  const improvements = [];

  if (avg >= 70) strengths.push(`Strong average score (${avg}/100) across questions.`);
  else if (avg >= 50) strengths.push(`You showed partial understanding (average ${avg}/100).`);
  else improvements.push(`Average score was ${avg}/100 — review core definitions and add examples.`);

  if (counts.correct >= 2) strengths.push(`You had ${counts.correct} answer(s) marked as largely correct.`);
  if (counts.incorrect >= 2) improvements.push('Several answers needed more precision — practice explaining concepts in your own words with examples.');

  improvements.push('Repeat the mock interview weekly and skim weak topics on the Courses page.');

  return {
    roundsCompleted: n,
    averageScore: avg,
    verdictCounts: counts,
    strengths: [...new Set(strengths)],
    improvements: [...new Set(improvements)],
    aiPowered: session.aiPowered,
    closingNote: session.aiPowered
      ? 'Great job completing an AI-graded session. Keep iterating on feedback.'
      : 'Add OPENAI_API_KEY to your server .env for smarter questions and grading.'
  };
}

router.post('/start', async (req, res) => {
  try {
    const topic = ['mixed', 'web', 'programming'].includes(req.body?.topic) ? req.body.topic : 'mixed';
    const maxRounds = Math.min(8, Math.max(3, parseInt(req.body?.maxRounds, 10) || 5));

    const sessionId = crypto.randomBytes(16).toString('hex');
    const aiPowered = !!process.env.OPENAI_API_KEY;

    let questionText;
    if (aiPowered) {
      try {
        questionText = await generateFirstQuestion(topic);
      } catch (e) {
        console.error('AI question gen failed:', e.message);
        questionText = pickFallbackQuestion(topic, 0);
      }
    } else {
      questionText = pickFallbackQuestion(topic, 0);
    }

    const session = {
      id: sessionId,
      topic,
      questionNumber: 1,
      maxRounds,
      currentQuestionText: questionText,
      scores: [],
      verdicts: [],
      transcript: [],
      aiPowered,
      startedAt: Date.now()
    };
    sessions.set(sessionId, session);

    const header = `**Question 1 of ${maxRounds}** · ${aiPowered ? 'AI-generated' : 'Practice mode (add API key for full AI)'}\n\n`;

    res.json({
      sessionId,
      html: mdToHtml(header + questionText),
      round: 1,
      maxRounds,
      aiPowered
    });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Failed to start interview.' });
  }
});

router.post('/reply', async (req, res) => {
  try {
    const { sessionId, answer } = req.body || {};
    if (!sessionId || typeof answer !== 'string') {
      return res.status(400).json({ message: 'sessionId and answer are required.' });
    }

    const session = sessions.get(sessionId);
    if (!session) {
      return res.status(404).json({ message: 'Session expired or invalid. Start again.' });
    }

    const q = session.currentQuestionText;
    const { questionNumber, maxRounds } = session;

    let result;
    if (session.aiPowered) {
      try {
        result = await evaluateAnswerAI(session, q, answer.trim());
      } catch (e) {
        console.error('AI evaluate failed:', e.message);
        result = fallbackEvaluate(q, answer, questionNumber, maxRounds);
        session.aiPowered = false;
      }
    } else {
      result = fallbackEvaluate(q, answer, questionNumber, maxRounds);
    }

    session.scores.push(result.score);
    session.verdicts.push(result.verdict);
    session.transcript.push({
      question: stripMd(q),
      answer: answer.trim(),
      verdict: result.verdict,
      score: result.score,
      feedback: result.feedback
    });

    const feedbackHtml = mdToHtml(result.feedback);

    /** After this answer, if we already completed maxRounds questions, end */
    const doneAfterThis = questionNumber >= maxRounds;

    if (doneAfterThis) {
      const summary = buildSummary(session);
      sessions.delete(sessionId);
      return res.json({
        done: true,
        verdict: result.verdict,
        score: result.score,
        feedback: result.feedback,
        feedbackHtml,
        round: questionNumber,
        maxRounds,
        summary
      });
    }

    /** More questions to go */
    let nextQ = result.next_question;
    if (!nextQ) {
      nextQ = pickFallbackQuestion(session.topic, questionNumber);
    }

    session.questionNumber += 1;
    session.currentQuestionText = nextQ;

    return res.json({
      done: false,
      verdict: result.verdict,
      score: result.score,
      feedback: result.feedback,
      feedbackHtml,
      nextHtml: mdToHtml(`**Question ${session.questionNumber} of ${maxRounds}**\n\n${nextQ}`),
      round: session.questionNumber,
      maxRounds
    });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Interview error.' });
  }
});

module.exports = router;
