// The EN / 한국어 button: shows the bookshelf's buttons and menus in Korean.
// English is the default. The pages are written in English; this file swaps the words on screen
// (text, tooltips and placeholders) for Korean ones when Korean is chosen. Book titles and
// teachers' own text are not changed.
(function () {
  'use strict';

  const KO = {
    // Header, sections and menus
    'Books': '책', 'Videos': '영상', 'Audio': '오디오', 'Teacher resources': '교사 자료', 'Menu': '메뉴',
    'English': '영어', 'Korean': '한국어', 'English side': '영어', 'Korean side': '한국어',
    'Add a book': '책 추가', 'Manage books': '책 관리', 'Class tools': '수업 도구', 'Log out': '로그아웃',
    'Bookshelf': '책장', 'Back to the bookshelf': '책장으로 돌아가기', 'Timer': '타이머', 'Name picker': '이름 뽑기',
    'Scoreboard': '점수판', 'Whiteboard': '화이트보드', 'Find a book': '책 찾기', 'Find a file': '파일 찾기',
    'Find a track': '트랙 찾기', 'Find a video': '영상 찾기', 'All': '전체', 'All books': '모든 책',
    'Continue where you left off': '이어서 보기', 'Loading books...': '책을 불러오는 중...', 'Loading...': '불러오는 중...',
    'Open all': '모두 펼치기', 'Close all': '모두 접기', 'Open the book': '책 열기', 'Open': '열기', 'Download': '다운로드',
    'Remove': '삭제', 'Tap again to remove': '한 번 더 누르면 삭제', 'Tap again to delete': '한 번 더 누르면 삭제',
    'Nothing matches your search.': '찾는 결과가 없습니다.', 'No videos yet.': '아직 영상이 없습니다.',
    'No audio yet.': '아직 오디오가 없습니다.', 'No teacher resources yet.': '아직 교사 자료가 없습니다.',
    'No tracks match your search.': '찾는 트랙이 없습니다.', 'Something went wrong': '문제가 생겼습니다',
    'Add videos': '영상 추가', 'Add audio': '오디오 추가', 'Add teacher resources': '교사 자료 추가',
    'Group': '그룹', 'Files': '파일', 'File': '파일', 'Upload': '올리기', 'Other': '기타', 'Songs': '노래',

    // Log in and teachers
    'Log in': '로그인', 'Password': '비밀번호', 'Open bookshelf': '책장 열기',
    'Enter the class password to open the books.': '비밀번호를 입력하면 책을 열 수 있습니다.',
    "Who's teaching?": '어느 선생님이세요?', 'Add a teacher': '선생님 추가',
    'Tap your name. Your recent books, pages, bookmarks, notes and class lists will be here.': '이름을 누르세요. 최근 본 책, 페이지, 책갈피, 메모, 반 명단이 그대로 나옵니다.',
    'Type your 4-number PIN': '4자리 PIN을 입력하세요', 'Not me': '제가 아니에요', 'Change my name or PIN': '이름 또는 PIN 바꾸기',
    'Forgot my PIN': 'PIN을 잊었어요', 'That PIN is not right.': 'PIN이 맞지 않습니다.', 'Name': '이름',
    'PIN (4 numbers)': 'PIN (숫자 4자리)', 'New PIN (4 numbers)': '새 PIN (숫자 4자리)', 'New PIN (optional)': '새 PIN (선택)',
    'The same PIN again': 'PIN 한 번 더', 'Your PIN now': '지금 PIN', 'The teacher password': '교사 비밀번호',
    'Save': '저장', 'Back': '뒤로', 'Remove this teacher': '이 선생님 삭제', 'Please type a name.': '이름을 입력하세요.',
    'The PIN must be 4 numbers.': 'PIN은 숫자 4자리여야 합니다.', 'The two PINs are not the same.': '두 PIN이 같지 않습니다.',
    'Type your name and choose a 4-number PIN that only you know.': '이름을 입력하고 나만 아는 4자리 PIN을 정하세요.',
    'Type the teacher password (the one used to open the bookshelf), then choose a new PIN.': '책장을 열 때 쓰는 교사 비밀번호를 입력하고 새 PIN을 정하세요.',
    'Type your PIN now, then change your name or choose a new PIN. Leave the new PIN empty to keep it.': '지금 PIN을 입력한 뒤 이름이나 PIN을 바꾸세요. 새 PIN을 비워 두면 그대로 유지됩니다.',
    'Type your PIN now first.': '먼저 지금 PIN을 입력하세요.', 'For example: Ms. Kim': '예: 김 선생님',
    'English teacher': '영어 선생님', 'Korean teacher': '한국어 선생님', 'Side': '책장', 'Which side?': '어느 책장?',
    'English books': '영어 책',
    'No books on the Korean side yet.': '한국어 책장에 아직 책이 없습니다.',
    'No books on the Korean side yet. ': '한국어 책장에 아직 책이 없습니다. ', 'Add books here': '여기에서 책 추가',
    '(they go on the Korean side).': '(한국어 책장에 들어갑니다).', 'Korean side.': '한국어 책장.', 'English side.': '영어 책장.',
    "Books you add here go on the Korean teachers' side. Tap English at the top to manage the English books.": '여기에서 추가한 책은 한국어 선생님 책장에 들어갑니다. 영어 책을 관리하려면 위의 영어를 누르세요.',
    "Books you add here go on the English side. Tap Korean at the top to manage the Korean teachers' books.": '여기에서 추가한 책은 영어 책장에 들어갑니다. 한국어 선생님 책을 관리하려면 위의 한국어를 누르세요.', 'Korean teachers\' books': '한국어 선생님 책',

    // Reader: top bar, toolbar and menus
    'Move': '이동', 'Pen': '펜', 'Highlight': '형광펜', 'Eraser': '지우개', 'Undo': '되돌리기', 'Clear': '지우기',
    'Show': '보기', 'Show ▾': '보기 ▾', 'More ▾': '더보기 ▾', 'Teacher': '교사', 'resources': '자료', 'Answers': '정답', 'Smaller': '작게', 'Fit': '맞춤', 'Bigger': '크게', 'Pages': '페이지', 'Full': '전체화면',
    'More': '더보기', 'Spotlight': '스포트라이트', 'Cover': '가리기', 'Focus': '확대 보기', 'Magnifier': '돋보기',
    'Move toolbar': '도구 막대 이동', 'Edit buttons': '버튼 편집', 'Move and turn pages': '움직이기와 페이지 넘기기',
    'Eraser: touch a line to remove it': '지우개: 선을 누르면 지워집니다', 'Clear the drawings on this page': '이 페이지의 그림 지우기',
    'Spotlight, cover, focus and magnifier': '스포트라이트, 가리기, 확대 보기, 돋보기', 'Show or hide the answers': '정답 보이기/숨기기',
    'Fit the page to the screen': '화면에 맞추기', 'One page or two pages': '한 페이지 또는 두 페이지', 'Full screen': '전체화면',
    'Toolbar position and more': '도구 막대 위치 등', 'Shine a light on one part of the page': '페이지의 한 부분만 비추기',
    'Hide part of the page and reveal it slowly': '페이지 일부를 가리고 천천히 보여 주기',
    'Drag a box around an activity to show it big': '활동을 네모로 감싸면 크게 보여 줍니다',
    'A magnifying lens you can move around': '움직일 수 있는 돋보기', 'Put the toolbar at the bottom, left or right': '도구 막대를 아래, 왼쪽, 오른쪽에 두기',
    'Add, move or change the play buttons on the pages': '페이지의 재생 버튼 추가, 이동, 변경',
    'Units, pages and bookmarks': '단원, 페이지, 책갈피', 'Units': '단원', 'Bookmarks': '책갈피', 'Page': '페이지',
    'Bookmark this page': '이 페이지 책갈피', 'Remove the bookmark for this page': '이 페이지 책갈피 지우기', 'Remove the bookmark': '책갈피 지우기',
    'Bookmark removed.': '책갈피를 지웠습니다.', 'Bookmarked. Find it under Units, pages and bookmarks (top left).': '책갈피를 했습니다. 왼쪽 위 단원, 페이지, 책갈피에서 찾을 수 있습니다.',
    'Focus on an activity': '활동 크게 보기', 'Add a sticky note': '메모 붙이기', 'Show or hide my notes': '내 메모 보이기/숨기기',
    'Notes hidden.': '메모를 숨겼습니다.', 'Notes shown.': '메모를 보여 줍니다.', 'Tap the page where the note should go.': '메모를 붙일 곳을 누르세요.',
    'Drag a box around the activity to show it big.': '활동을 네모로 감싸면 크게 보여 줍니다.',
    'Opening book...': '책을 여는 중...', 'Previous page': '이전 페이지', 'Next page': '다음 페이지', 'Page number': '페이지 번호',
    'Student Book': '스튜던트북', 'Workbook': '워크북', 'Open the matching page in the other book': '다른 책의 같은 단원 열기',
    'Close': '닫기', 'Cancel': '취소', 'Done': '완료', 'Delete': '삭제', 'Listen': '듣기', 'Video': '영상', 'Play all': '모두 재생',
    'Slow': '느리게', 'Normal': '보통', 'Fast': '빠르게', 'Repeat': '반복', 'Open page': '페이지 열기', 'Previous track': '이전 트랙',
    'Next track': '다음 트랙', 'Play or pause': '재생/일시정지', 'Play / pause': '재생/일시정지', 'Pause': '일시정지', 'Back 5s': '5초 뒤로',
    'Play the next track when this one ends': '끝나면 다음 트랙 재생', 'Play this track again and again': '이 트랙 계속 반복',
    'Repeat one part: tap at the start, then at the end': '구간 반복: 시작에서 한 번, 끝에서 한 번 누르세요',
    'Tap to hide or show this answer': '눌러서 정답 보이기/숨기기', 'Show this answer': '정답 보기', 'Tap to hide the answer': '눌러서 정답 숨기기',

    // Class tools
    'Start': '시작', 'Team A': 'A팀', 'Team B': 'B팀', 'My class': '우리 반', 'Add the names of your students with Edit names.': '이름 편집에서 학생 이름을 넣으세요.',
    'Edit names': '이름 편집', 'Pick': '뽑기', 'Reset': '다시', 'Teams': '팀',

    // Manage books
    'Drop books here': '여기에 책을 끌어다 놓으세요', 'Choose a folder': '폴더 선택',
    "Drag a book's folder from your computer and drop it in this box. Several book folders at once are fine. You can also drop a zip file, or a PDF together with its sound and video files.": '컴퓨터에서 책 폴더를 끌어다 이 상자에 놓으세요. 여러 폴더도 한 번에 됩니다. zip 파일이나 PDF와 소리·영상 파일을 함께 놓아도 됩니다.',
    'Add a new book': '새 책 추가', 'Title': '제목', 'Shelf': '책꽂이', 'Level': '레벨', 'Subtitle (optional)': '부제 (선택)',
    "The book's PDF": '책 PDF', 'Cover picture (optional)': '표지 그림 (선택)', 'Sound and video files (optional)': '소리·영상 파일 (선택)',
    'Or a whole folder of sound and video files': '또는 소리·영상 폴더 전체', 'Add book': '책 추가', 'Add books from a zip file': 'zip 파일로 책 추가',
    'Zip file': 'zip 파일', 'Upload and add': '올리고 추가', 'Books on the shelf': '책장에 있는 책',
    "Choose the book's PDF and give it a title. The sound and video files can be added now or later.": '책 PDF를 고르고 제목을 입력하세요. 소리·영상 파일은 지금 또는 나중에 넣을 수 있습니다.',
    'Unpacking...': '푸는 중...', 'Ready': '준비됨', 'Uploading': '올리는 중', 'Saved': '저장됨', 'Saved.': '저장했습니다.',
    'Book PDF saved': '책 PDF 저장됨', 'Cover saved': '표지 저장됨', 'Waiting': '대기 중',
  };

  // Text that has a part which changes, such as a name or a number.
  const KO_PATTERNS = [
    [/^Switch teacher \((.+)\)$/, '선생님 바꾸기 ($1)'],
    [/^Teacher resources: (.+)$/, '교사 자료: $1'],
    [/^Getting (\d+) files? ready$/, '파일 $1개 준비 중'],
    [/^Uploading (.+)$/, '$1 올리는 중'],
    [/^Unit (\d+)$/, '$1단원'],
    [/^p\. (\d+)$/, '$1쪽'],
  ];

  let lang = 'en';
  try { lang = localStorage.getItem('lang') === 'ko' ? 'ko' : 'en'; } catch (e) { /* private mode */ }
  window.currentLang = () => lang;
  window.setLang = (l) => {
    try { localStorage.setItem('lang', l === 'ko' ? 'ko' : 'en'); } catch (e) { /* private mode */ }
    location.reload();
  };
  window.t = (text) => (lang === 'ko' ? toKo(text) : text);
  document.documentElement.lang = lang === 'ko' ? 'ko' : 'en';
  if (lang !== 'ko') return;

  function toKo(text) {
    const key = text.trim();
    if (!key) return text;
    let out = KO[key];
    if (out === undefined) {
      for (const [re, rep] of KO_PATTERNS) if (re.test(key)) { out = key.replace(re, rep); break; }
    }
    if (out === undefined) return text;
    return text.replace(key, out);
  }

  // Leave the books themselves (pages, buttons on pages, notes) and anything typed in alone.
  const SKIP = 'script, style, textarea, input, select, [contenteditable], .page, .hotspot, .note, .no-translate, .ct-name';
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  // Search boxes and other fields still get their hint text (placeholder) translated.
  const SKIP_ALL = '.page, .hotspot, .note, .no-translate, .ct-name';

  function fixElement(el) {
    if (!el.closest) return;
    if (el.closest(SKIP_ALL)) return;
    if (el.closest(SKIP) && !el.matches('input, textarea, select')) return;
    for (const a of ATTRS) {
      const v = el.getAttribute && el.getAttribute(a);
      if (v) { const k = toKo(v); if (k !== v) el.setAttribute(a, k); }
    }
  }
  function fixTree(root) {
    if (root.nodeType === 3) {
      const p = root.parentElement;
      if (p && !p.closest(SKIP)) { const k = toKo(root.nodeValue); if (k !== root.nodeValue) root.nodeValue = k; }
      return;
    }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) {
      fixElement(root);
      if (root.closest(SKIP)) return;
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        if (n.nodeType === 1 && n.matches(SKIP)) { fixElement(n); return NodeFilter.FILTER_REJECT; }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 3) { const k = toKo(n.nodeValue); if (k !== n.nodeValue) n.nodeValue = k; }
      else fixElement(n);
    }
  }

  const start = () => {
    fixTree(document.body);
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'childList') m.addedNodes.forEach(fixTree);
        else if (m.type === 'characterData') fixTree(m.target);
        else if (m.type === 'attributes') fixElement(m.target);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
  if (document.title) document.title = toKo(document.title);
})();
