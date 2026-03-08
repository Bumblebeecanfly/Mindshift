// MindShift Service Worker v2.0
// Handles: PWA caching, push notifications, scheduled daily quotes with personality modes

const CACHE_NAME = 'mindshift-v2';
const ASSETS = ['/', '/index.html'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(c => c || fetch(e.request)));
});

// ── MODE CONFIG ──────────────────────────────────────────────────
const MODES = {
  wisdom: {
    tone: 'philosophical, introspective, emotionally vast — in the style of Marcus Aurelius',
    notifTitle: 'MindShift ✦ Daily Wisdom',
  },
  brutal: {
    tone: 'direct, confronting, uncomfortably honest — no comfort, pure signal',
    notifTitle: 'MindShift ⚡ Brutal Truth',
  },
  calm: {
    tone: 'peaceful, meditative, Zen-like — soft power, stillness',
    notifTitle: 'MindShift 🌿 Calm Mind',
  },
};

const CAT_LABELS = {
  discipline: 'Discipline', stoicism: 'Stoicism', success: 'Success',
  philosophy: 'Life Philosophy', focus: 'Focus', resilience: 'Resilience',
  self_respect: 'Self-Respect', consistency: 'Consistency',
};

const FALLBACKS = {
  wisdom: [
    'The mind that is still finds more truth than the mind always seeking.',
    'Every distraction is a vote against the life you say you want.',
    'Stillness is not absence of movement. It is presence of purpose.',
  ],
  brutal: [
    'Most of your suffering is a story you keep choosing to repeat.',
    'Comfort is the enemy wearing the face of a friend.',
    'You already know what to do. The rest is excuses.',
  ],
  calm: [
    'Breathe. The storm that feels eternal passes through without a name.',
    'The river does not fight its banks. It simply finds its way.',
    'Peace is not found at the end of the path. It is the path.',
  ],
};

// ── SCHEDULING ──────────────────────────────────────────────────
let scheduledAlarm = null;
let scheduleConfig = { time: '08:00', category: 'philosophy', mode: 'wisdom' };

self.addEventListener('message', e => {
  const { type, time, category, mode } = e.data || {};
  if (type === 'SCHEDULE') {
    scheduleConfig = { time, category, mode: mode || 'wisdom' };
    scheduleDaily(time, category, mode || 'wisdom');
  }
  if (type === 'DEMO') {
    setTimeout(() => triggerQuoteNotification(category, mode || 'wisdom'), 3000);
  }
});

function scheduleDaily(time, category, mode) {
  if (scheduledAlarm) clearTimeout(scheduledAlarm);
  const [h, m] = time.split(':').map(Number);

  function next() {
    const now = new Date();
    const t = new Date(); t.setHours(h, m, 0, 0);
    if (t <= now) t.setDate(t.getDate() + 1);
    const delay = t - now;
    scheduledAlarm = setTimeout(async () => {
      await triggerQuoteNotification(category, mode);
      next();
    }, delay);
  }

  next();
}

async function triggerQuoteNotification(category, mode) {
  const quote = await generateQuote(category, mode);
  const modeConfig = MODES[mode] || MODES.wisdom;

  await self.registration.showNotification(modeConfig.notifTitle, {
    body: quote,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-72.png',
    tag: 'mindshift-daily',
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url: '/', category, mode },
    actions: [
      { action: 'open', title: '✦ Open App' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  });
}

async function generateQuote(category, mode) {
  const catLabel = CAT_LABELS[category] || 'Philosophy';
  const modeConfig = MODES[mode] || MODES.wisdom;
  const fallbacks = FALLBACKS[mode] || FALLBACKS.wisdom;

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 80,
        messages: [{
          role: 'user',
          content: `Generate a single philosophical quote about "${catLabel}" ${modeConfig.tone}. Under 20 words. Raw text only, no quotation marks.`
        }]
      })
    });
    if (!res.ok) throw new Error('API error');
    const data = await res.json();
    const text = data.content?.[0]?.text?.trim();
    if (!text) throw new Error('Empty');
    return text.replace(/^["'"'"']+|["'"'"']+$/g, '').trim();
  } catch {
    return fallbacks[Math.floor(Math.random() * fallbacks.length)];
  }
}

self.addEventListener('notificationclick', e => {
  e.notification.close();
  if (e.action === 'dismiss') return;
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (c.url.includes(self.location.origin)) return c.focus();
      }
      return clients.openWindow('/');
    })
  );
});
