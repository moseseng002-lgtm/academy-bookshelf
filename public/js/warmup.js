// Warm-up / discussion starters for a book, and a big "Project on screen" view for one question.
// Load after collections.js (which keeps the saved questions) and before shelf.js.
//
// The prompts are made here in the browser from simple rules, with no internet: the book's title, its
// shelf (the category), tags, description and level choose what to ask and how simply to ask it:
//   1. Cover prediction   - look at the cover and the title, and guess
//   2. Opening question   - about the book's topic (family, animals, weather...) when one is found
//   3. Theme tie-in       - connect the book to the students' own lives, or to its characters
// "New ideas" picks other wordings. The teacher can save any prompt (and edit it) or write their own:
// those are kept per book in "warmup-questions" (see collections.js).
//
// generate(book, seed) needs no page, so test/warmup.test.js can check it.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WarmUp = api.mount(root);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- Rules
  // Young: starters, phonics, level 1-2. Older: level 5 and up. Everything else: middle.
  function band(book) {
    const text = [book.level, book.shelf, book.title, book.subtitle].filter(Boolean).join(' ').toLowerCase();
    if (/\b(starter|beginner|phonics|kinder|kindergarten|pre-?k|preschool|first steps|abc)\b/.test(text)) return 'young';
    const m = String(book.level || '').match(/(\d+)/) || text.match(/\b(?:level|lv\.?|grade|book|course)\s*(\d+)\b/);
    const n = m ? Number(m[1]) : NaN;
    if (n <= 2) return 'young';
    if (n >= 5) return 'older';
    return 'middle';
  }

  // Topics found in the book's words. Each has questions for young learners and for older ones;
  // {t} is the title and {topic} the topic's name.
  const TOPICS = [
    { name: 'family and friends', re: /\b(famil(y|ies)|friends?|mother|father|mom|dad|brother|sister|grandma|grandpa)\b/,
      young: ['Who is in your family? Point and say three people.', 'Who is your best friend? What do you play together?'],
      older: ['What makes someone a good friend? Give one example from your life.', 'How are families different around the world? How are they the same?'] },
    { name: 'animals', re: /\b(animals?|pets?|zoo|farm animals?|birds?|insects?|bugs?|wild|jungle|ocean|sea creatures?|dogs?|cats?)\b/,
      young: ['What is your favourite animal? Can you move like it?', 'Name three animals in one minute. Go!'],
      older: ['Which animal would you like to be for one day? Why?', 'How do animals help people? How do people help animals?'] },
    { name: 'homes', re: /\b(homes?|houses?|rooms?|bedroom|kitchen|furniture)\b/,
      young: ['What is in your bedroom? Say three things.', 'Where do you like to play at home?'],
      older: ['Describe your dream home in three sentences.', 'What makes a house feel like a home?'] },
    { name: 'weather and seasons', re: /\b(weather|seasons?|spring|summer|autumn|fall|winter|rain|snow|sunny|cloudy)\b/,
      young: ['Look outside. What is the weather like today?', 'What is your favourite season? What do you wear then?'],
      older: ['What is the best season for a holiday? Why?', 'How does the weather change what you do after school?'] },
    { name: 'food', re: /\b(food|lunch|dinner|breakfast|fruits?|vegetables?|cook(ing)?|kitchen|eat|snacks?|farm)\b/,
      young: ['What did you eat for breakfast today?', 'Do you like fruit or vegetables more? Name one.'],
      older: ['Where does your favourite food come from, before it gets to the shop?', 'If you could cook one meal for the class, what would it be?'] },
    { name: 'towns and cities', re: /\b(towns?|city|cities|country(side)?|village|neighbou?rhood|places?|shops?|streets?)\b/,
      young: ['What can you see on the way to school?', 'Do you like the city or the country? Why?'],
      older: ['Would you rather live in a big city or a small village? Give two reasons.', 'What is one thing you would change about your neighbourhood?'] },
    { name: 'music', re: /\b(music|songs?|bands?|instruments?|sing(ing)?|dance|dancing|piano|guitar|drums?)\b/,
      young: ['Can you clap a rhythm? Everyone, copy me!', 'What instrument would you like to play?'],
      older: ['What song is stuck in your head this week? What is it about?', 'How does music change how you feel?'] },
    { name: 'health and the body', re: /\b(health(y)?|body|bodies|exercise|sports?|sick|doctor|teeth|sleep)\b/,
      young: ['Show me how you exercise! What sport do you like?', 'Touch your head, shoulders, knees and toes!'],
      older: ['What are three things you do to stay healthy?', 'Which is more important: food, sleep or exercise? Why?'] },
    { name: 'school', re: /\b(school|class(room)?|teachers?|lessons?|homework|subjects?)\b/,
      young: ['What is in your school bag today?', 'What is your favourite thing to do at school?'],
      older: ['If you could invent a new school subject, what would it be?', 'What is one thing you learned this week that surprised you?'] },
    { name: 'numbers', re: /\b(numbers?|count(ing)?|math(s)?|shapes?|money|time|clocks?)\b/,
      young: ['Count the people in our class. How many?', 'What shapes can you see in the room?'],
      older: ['Where do you use numbers outside of school?', 'Estimate: how many books are in this room?'] },
    { name: 'colours and art', re: /\b(colou?rs?|paint(ing)?|art|draw(ing)?|rainbow)\b/,
      young: ['Find something red in the room. Point to it!', 'What happens when you mix blue and yellow?'],
      older: ['What colour shows your mood today? Why?', 'If you painted our classroom, what colours would you use?'] },
    { name: 'science and nature', re: /\b(science|nature|plants?|trees?|alive|living|space|planets?|stars?|earth|water|energy|experiments?)\b/,
      young: ['Is a tree alive? How do you know?', 'What do plants need to grow?'],
      older: ['What is one question about nature you have always wanted answered?', 'How can we tell if something is living or not living?'] },
    { name: 'transport and travel', re: /\b(transport|travel|trips?|cars?|buses?|trains?|planes?|boats?|journey|holiday|vacation)\b/,
      young: ['How do you come to school? By bus, car or on foot?', 'Where would you like to go on a trip?'],
      older: ['Describe the best trip you have ever taken.', 'What will cars and buses be like in 50 years?'] },
    { name: 'jobs', re: /\b(jobs?|work(ers?)?|occupations?|doctors?|farmers?|firefighters?|police)\b/,
      young: ['What do you want to be when you grow up?', 'Act out a job. Can the class guess it?'],
      older: ['Which job helps people the most? Why?', 'What job do you think will exist in the future that does not exist today?'] },
    { name: 'holidays', re: /\b(christmas|holidays?|halloween|chuseok|seollal|new year|birthday|festival|celebrat(e|ion))\b/,
      young: ['What do you like about holidays?', 'How do you celebrate your birthday?'],
      older: ['What is a holiday tradition in your family?', 'Which holiday from another country would you like to try? Why?'] },
    { name: 'clothes', re: /\b(clothes|clothing|shirts?|shoes|hats?|wear(ing)?|uniforms?)\b/,
      young: ['What colour are your shoes today?', 'What do you wear when it is cold?'],
      older: ['Should students wear school uniforms? Why or why not?', 'Describe your favourite outfit.'] },
    { name: 'feelings', re: /\b(feelings?|emotions?|happy|sad|angry|scared|kind(ness)?)\b/,
      young: ['Show me a happy face! Now a surprised face!', 'What makes you happy?'],
      older: ['Describe a time when you felt proud.', 'How can you tell how a friend is feeling without asking?'] },
  ];
  // The kind of book: stories get character questions; grammar, phonics and test books get their own.
  const KINDS = [
    { kind: 'story', re: /\b(story|stories|reader|readers|fiction|tale|tales|novel|adventure|fairy|picture book|graded)\b/ },
    { kind: 'phonics', re: /\b(phonics|sounds?|letters?|alphabet|abc|spelling)\b/ },
    { kind: 'grammar', re: /\b(grammar|verbs?|tenses?|sentences?|writing)\b/ },
    { kind: 'review', re: /\b(tests?|review|exam|quiz|assessment|revision|workbook)\b/ },
  ];

  // Cover predictions, by age band. {t} is the title.
  const COVER = {
    young: [
      'Look at the cover of “{t}”. What can you see?',
      'Look at the cover. What colours and things do you see? What will we read about?',
      'Look at the picture on the cover. Who or what is it? Tell your partner.',
    ],
    middle: [
      'Look at the cover of “{t}”. What do you think this book is about? What clues help you?',
      'Read the title “{t}”. Predict three words you think we will find inside.',
      'Look at the cover for 10 seconds, then close your eyes. What do you remember?',
    ],
    older: [
      'Look at the cover and the title “{t}”. Make a prediction: what is this book about, and what makes you think so?',
      'Why do you think the author chose the title “{t}”? What does it make you wonder?',
      'Read the title “{t}”. Write one question you hope this book will answer.',
    ],
  };
  const OPENING = {
    young: ['What is your favourite book? Why do you like it?', 'Show me a thumbs up if you like reading! What do you like to read about?', 'What did you do yesterday? Tell your partner in one sentence.'],
    middle: ['What do you already know about {topic}? Share one fact.', 'Think about the last book we read. How might this one be different?', 'What is one thing you want to learn today?'],
    older: ['What do you already know about {topic}? What would you like to find out?', 'Think of a book you loved. What made it good? Could this one be like that?', 'What makes a book worth reading?'],
  };
  const TIE_IN = {
    story: {
      young: ['Who do you think is in this story? Is it a person or an animal?', 'Do you think this story will be happy, funny or scary? Show me with your face!'],
      middle: ['Who do you think the main character is? What might they want?', 'Where and when do you think this story happens? What clues tell you?'],
      older: ['What problem do you think the main character will face? How might they solve it?', 'If you were in this story, which character would you want to be? Why?'],
    },
    phonics: {
      young: ['Say the first sound of your name. Who has the same sound?', 'Find something in the room that starts with the sound /b/.'],
      middle: ['Think of three words that rhyme with “cat”. Go!', 'Find a word on the cover. What sound does it start with?'],
      older: ['Which English sound is the hardest for you? Let’s practise it together.', 'Find a word on the cover with a long vowel sound.'],
    },
    grammar: {
      young: ['Tell me one thing you can do. Start with “I can…”.', 'Say one sentence about your friend.'],
      middle: ['Tell your partner three things you did yesterday. Listen for -ed!', 'Make a sentence with the word “because”.'],
      older: ['Describe your weekend in three sentences, each with a different verb tense.', 'Make the longest correct sentence you can about today’s weather.'],
    },
    review: {
      young: ['What new word do you remember from last time? Say it and act it out.', 'Show me with your fingers: how ready do you feel today, from 1 to 5?'],
      middle: ['What do you remember best from the last unit? Tell your partner.', 'What was the hardest part of the last unit? Let’s talk about it.'],
      older: ['Summarise the last unit in one sentence.', 'What question do you think will be on the test? Ask the class.'],
    },
    topic: {
      young: ['Tell your partner one word about {topic}. Ready, go!', 'What do you know about {topic}? Say one thing.'],
      middle: ['How is {topic} part of your life? Give one example.', 'Tell your partner one thing you like and one thing you don’t like about {topic}.'],
      older: ['Why do you think people write books about {topic}?', 'How would your day be different without {topic}?'],
    },
    general: {
      young: ['If you could jump into this book, what would you do first?', 'Who would you read this book with? Why?'],
      middle: ['If you could ask the author one question, what would it be?', 'Who in your family would like this book? Why?'],
      older: ['What do you think the author wants us to learn from this book?', 'How might this book connect to something happening in the world today?'],
    },
  };

  // A small, steady hash so the same book gets the same prompts until "New ideas" is pressed.
  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const pick = (list, key, seed) => list[(hash(key) + seed) % list.length];
  const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  const shortTitle = (t) => {
    const s = String(t || '').trim() || 'this book';
    return s.length > 60 ? s.slice(0, 57).replace(/\s+\S*$/, '') + '…' : s;
  };

  /** What the rules see in a book: { band, topic (or null), kind (or null) }. */
  function analyse(book) {
    const b = book || {};
    const words = [b.title, b.subtitle, b.shelf, b.level, b.description, ...(Array.isArray(b.tags) ? b.tags : [])].filter(Boolean).join(' ').toLowerCase();
    const topic = TOPICS.find((t) => t.re.test(words)) || null;
    const kind = (KINDS.find((k) => k.re.test(words)) || {}).kind || null;
    return { band: band(b), topic, kind };
  }

  /** Three prompts for a book: [{ kind: 'cover' | 'opening' | 'tie-in', label, text }]. */
  function generate(book, seed = 0) {
    const b = book || {};
    const { band: age, topic, kind } = analyse(b);
    const id = String(b.id || b.title || '');
    const vars = { t: shortTitle(b.title), topic: topic ? topic.name : 'this topic' };
    const s = Math.max(0, Math.floor(Number(seed) || 0));
    const cover = fill(pick(COVER[age], id + '|cover', s), vars);
    let opening;
    if (topic) opening = pick(topic[age === 'young' ? 'young' : 'older'].concat(age === 'middle' ? topic.young : []), id + '|open', s);
    else opening = pick(OPENING[age].filter((q) => !q.includes('{topic}')), id + '|open', s);
    const tieList = kind ? TIE_IN[kind][age] : topic ? TIE_IN.topic[age] : TIE_IN.general[age];
    const tie = fill(pick(tieList, id + '|tie', s), vars);
    return [
      { kind: 'cover', label: 'Cover prediction', text: cover },
      { kind: 'opening', label: topic ? `Opening question · ${topic.name}` : 'Opening question', text: fill(opening, vars) },
      { kind: 'tie-in', label: kind === 'story' ? 'Character tie-in' : 'Theme tie-in', text: tie },
    ];
  }

  const core = { generate, analyse, band };

  // ================================================================ In the browser
  core.mount = function mount(win) {
    const doc = win.document;
    // ICONS (common.js) is a page-wide const, not a property of window.
    const icons = typeof ICONS !== 'undefined' ? ICONS : null; // eslint-disable-line no-undef
    if (icons) {
      Object.assign(icons, {
        project: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="M9 8.5h6M9 11.5h4"/>',
        spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
        shuffle: '<path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4"/><path d="M19 5l2 2-2 2M19 15l2 2-2 2"/>',
        save: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="M12 7v6M9 10h6"/>',
      });
    }
    const esc = (s) => (win.escapeHtml ? win.escapeHtml(s) : String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`));
    const ic = (n) => (win.icon ? win.icon(n) : '');
    const notify = (text, opts) => { if (win.UI) win.UI.notify(text, opts); };
    const saved = () => win.Collections.questions;
    // Which set of ideas each book shows on this page ("New ideas" moves it on). Not saved.
    const seeds = new Map();

    // ---------------------------------------------------------------- The drawer section
    function detailSection(book) {
      const sec = doc.createElement('section');
      sec.className = 'detail-section warmup';
      sec.innerHTML = `
        <div class="detail-h-row">
          <h4 class="detail-h">${ic('spark')}<span>Warm-up / Discussion starter</span></h4>
          <button class="btn ghost small" type="button" data-shuffle title="Show other prompts">${ic('shuffle')}<span>New ideas</span></button>
        </div>
        <ol class="wu-list wu-made"></ol>
        <h5 class="wu-sub">My questions for this book</h5>
        <ol class="wu-list wu-mine"></ol>
        <form class="wu-add" autocomplete="off">
          <label class="visually-hidden" for="wu-new-${esc(book.id)}">Write your own question</label>
          <textarea id="wu-new-${esc(book.id)}" rows="2" maxlength="${win.Collections.QUESTION_MAX}" placeholder="Write your own question…"></textarea>
          <button class="btn secondary small" type="submit">${ic('plus')}<span>Save question</span></button>
        </form>`;
      const made = sec.querySelector('.wu-made');
      const mine = sec.querySelector('.wu-mine');
      let editing = -1;
      const prompts = () => generate(book, seeds.get(book.id) || 0);
      const allTexts = () => [...prompts().map((p) => p.text), ...saved().get(book.id)];

      const row = (text, label, i, own) => `
        <li class="wu-item${own ? ' own' : ''}">
          <div class="wu-text">${label ? `<span class="wu-label">${esc(label)}</span>` : ''}<p class="no-translate">${esc(text)}</p></div>
          <div class="wu-actions">
            <button class="btn small wu-project" type="button" data-project="${own ? 'm' : 'g'}${i}" aria-label="Project on screen: ${esc(text)}">${ic('project')}<span>Project on screen</span></button>
            ${own
              ? `<button class="btn ghost small icon-only" type="button" data-edit="${i}" title="Edit" aria-label="Edit question ${i + 1}">${ic('pen')}</button>
                 <button class="btn ghost small icon-only" type="button" data-del="${i}" title="Delete" aria-label="Delete question ${i + 1}">${ic('trash')}</button>`
              : `<button class="btn ghost small icon-only" type="button" data-keep="${i}" title="Save to my questions (then you can edit it)" aria-label="Save to my questions: ${esc(text)}">${ic('save')}</button>`}
          </div>
        </li>`;
      const editRow = (text, i) => `
        <li class="wu-item own editing"><form class="wu-edit" data-i="${i}" autocomplete="off">
          <textarea rows="3" maxlength="${win.Collections.QUESTION_MAX}" aria-label="Edit question ${i + 1}">${esc(text)}</textarea>
          <div class="wu-actions"><button class="btn small" type="submit">Save</button><button class="btn ghost small" type="button" data-cancel>Cancel</button></div>
        </form></li>`;
      function draw(focusSel) {
        made.innerHTML = prompts().map((p, i) => row(p.text, p.label, i, false)).join('');
        const qs = saved().get(book.id);
        mine.innerHTML = qs.length
          ? qs.map((q, i) => (i === editing ? editRow(q, i) : row(q, '', i, true))).join('')
          : '<li class="wu-empty">Nothing saved yet. Save a prompt above, or write your own below.</li>';
        if (focusSel) { const el = sec.querySelector(focusSel); if (el) el.focus({ preventScroll: true }); }
      }
      const onSaved = () => {
        if (!sec.isConnected) { doc.removeEventListener('questions-change', onSaved); return; }
        if (editing < 0) draw();
      };
      doc.addEventListener('questions-change', onSaved);

      sec.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-shuffle')) {
          seeds.set(book.id, (seeds.get(book.id) || 0) + 1);
          draw();
          return;
        }
        if (b.dataset.project) {
          const gen = prompts().map((p) => p.text);
          const at = b.dataset.project[0] === 'g' ? Number(b.dataset.project.slice(1)) : gen.length + Number(b.dataset.project.slice(1));
          project(allTexts(), at, { title: book.title, opener: b });
          return;
        }
        if (b.dataset.keep) {
          const text = prompts()[Number(b.dataset.keep)].text;
          const qs = saved().get(book.id);
          if (qs.includes(text)) { notify('That question is already saved'); return; }
          if (qs.length >= win.Collections.QUESTIONS_PER_BOOK) { notify(`A book can keep up to ${win.Collections.QUESTIONS_PER_BOOK} questions.`); return; }
          saved().set(book.id, [...qs, text]);
          notify('Saved to My questions. You can edit it there.');
          return;
        }
        if (b.dataset.edit) { editing = Number(b.dataset.edit); draw('.wu-edit textarea'); const t = sec.querySelector('.wu-edit textarea'); if (t) t.setSelectionRange(t.value.length, t.value.length); return; }
        if (b.hasAttribute('data-cancel')) { const i = editing; editing = -1; draw(`[data-edit="${i}"]`); return; }
        if (b.dataset.del) {
          const before = saved().get(book.id);
          const i = Number(b.dataset.del);
          saved().set(book.id, before.filter((_, j) => j !== i));
          const next = sec.querySelector(`[data-del="${Math.min(i, before.length - 2)}"]`) || sec.querySelector('.wu-add textarea');
          if (next) next.focus({ preventScroll: true });
          notify('Question deleted', { undo: () => saved().set(book.id, before) });
        }
      });
      sec.addEventListener('submit', (e) => {
        e.preventDefault();
        const form = e.target;
        const t = form.querySelector('textarea');
        const text = win.Collections.cleanQuestion(t.value);
        if (form.matches('.wu-edit')) {
          const i = Number(form.dataset.i);
          const qs = saved().get(book.id);
          if (!text) { t.focus(); return; }
          qs[i] = text;
          editing = -1;
          saved().set(book.id, qs);
          draw(`[data-edit="${i}"]`);
          return;
        }
        if (!text) { t.focus(); return; }
        const qs = saved().get(book.id);
        if (qs.includes(text)) { notify('That question is already saved'); return; }
        if (qs.length >= win.Collections.QUESTIONS_PER_BOOK) { notify(`A book can keep up to ${win.Collections.QUESTIONS_PER_BOOK} questions.`); return; }
        saved().set(book.id, [...qs, text]);
        t.value = '';
        t.focus();
      });
      // Enter saves (Shift+Enter for a new line). Escape while editing cancels the edit, not the drawer:
      // UI.sheet takes Escape at the document (capture), so it is caught a step earlier, on the window.
      sec.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('textarea')) {
          e.preventDefault();
          e.target.form.requestSubmit();
        }
      });
      const onEsc = (e) => {
        if (!sec.isConnected) { win.removeEventListener('keydown', onEsc, true); return; }
        if (e.key === 'Escape' && editing >= 0 && e.target.closest && e.target.closest('.wu-edit')) {
          e.stopPropagation();
          e.preventDefault();
          const i = editing;
          editing = -1;
          draw(`[data-edit="${i}"]`);
        }
      };
      win.addEventListener('keydown', onEsc, true);
      draw();
      return sec;
    }

    // ---------------------------------------------------------------- Project on screen
    // A clean full-window view with one question in giant type. Escape or the close button ends it;
    // the arrow keys (or the buttons) step through the book's other prompts. While it is open, it keeps
    // every key to itself, so shortcuts on the page underneath never fire.
    let current = null;
    function project(texts, index = 0, { title = '', opener } = {}) {
      if (current) current.close();
      const list = (Array.isArray(texts) ? texts : [texts]).map((t) => String(t || '').trim()).filter(Boolean);
      if (!list.length) return;
      let at = Math.min(Math.max(0, index), list.length - 1);
      const back = opener || doc.activeElement;
      const el = doc.createElement('div');
      el.className = 'wu-stage';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', 'Discussion question on screen');
      el.tabIndex = -1;
      el.innerHTML = `
        <div class="wu-stage-top">
          <span class="wu-stage-book no-translate">${esc(title)}</span>
          <span class="wu-stage-count" aria-live="polite"></span>
          ${doc.fullscreenEnabled ? `<button class="wu-stage-btn" type="button" data-full title="Full screen" aria-label="Full screen">${ic('full')}</button>` : ''}
          <button class="wu-stage-btn" type="button" data-close title="Close (Esc)" aria-label="Close">${ic('close')}</button>
        </div>
        <p class="wu-stage-q no-translate" aria-live="polite"></p>
        <div class="wu-stage-nav">
          <button class="wu-stage-btn big" type="button" data-prev aria-label="Previous question">${ic('back')}</button>
          <button class="wu-stage-btn big" type="button" data-next aria-label="Next question">${ic('next')}</button>
        </div>`;
      const q = el.querySelector('.wu-stage-q');
      const count = el.querySelector('.wu-stage-count');
      const prev = el.querySelector('[data-prev]');
      const next = el.querySelector('[data-next]');
      function show() {
        const text = list[at];
        q.textContent = text;
        // Longer questions get a little smaller type so they still fit the screen.
        q.dataset.len = text.length > 160 ? 'xl' : text.length > 100 ? 'l' : text.length > 50 ? 'm' : 's';
        count.textContent = list.length > 1 ? `${at + 1} / ${list.length}` : '';
        el.querySelector('.wu-stage-nav').hidden = list.length < 2;
        prev.disabled = at === 0;
        next.disabled = at === list.length - 1;
      }
      const go = (d) => { const n = at + d; if (n >= 0 && n < list.length) { at = n; show(); } };
      function onKey(e) {
        // Everything typed goes to this view while it is open.
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); close(); return; }
        if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.target.closest('button'))) { e.preventDefault(); go(1); return; }
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); return; }
        if (e.key !== 'Tab') return;
        const items = [...el.querySelectorAll('button:not([disabled])')].filter((x) => x.offsetParent !== null);
        if (!items.length) { e.preventDefault(); return; }
        const first = items[0];
        const last = items[items.length - 1];
        if (!el.contains(doc.activeElement)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && (doc.activeElement === first || doc.activeElement === el)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      function close() {
        if (current !== api) return;
        current = null;
        win.removeEventListener('keydown', onKey, true);
        if (doc.fullscreenElement === el && doc.exitFullscreen) doc.exitFullscreen().catch(() => {});
        el.classList.remove('open');
        const done = () => el.remove();
        el.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 400);
        if (back && back.focus && doc.contains(back)) back.focus({ preventScroll: true });
      }
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-close')) close();
        else if (b.hasAttribute('data-prev')) go(-1);
        else if (b.hasAttribute('data-next')) go(1);
        else if (b.hasAttribute('data-full')) {
          if (doc.fullscreenElement) doc.exitFullscreen().catch(() => {});
          else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
        }
      });
      // Window, capture: before the drawer underneath and the page's shortcuts see the key.
      win.addEventListener('keydown', onKey, true);
      doc.body.appendChild(el);
      show();
      const api = { close };
      current = api;
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
      setTimeout(() => el.querySelector('[data-close]').focus({ preventScroll: true }), 50);
      return api;
    }

    return Object.assign(core, { detailSection, project, isProjecting: () => Boolean(current) });
  };

  return core;
});
