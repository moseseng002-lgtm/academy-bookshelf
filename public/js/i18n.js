// The EN / 한국어 button: shows the bookshelf's buttons and menus in Korean.
// English is the default. The pages are written in English; this file swaps the words on screen
// (text, tooltips and placeholders) for Korean ones when Korean is chosen. Book titles and
// teachers' own text are not changed.
(function () {
  'use strict';

  const KO = {
    // Header, sections and menus
    // Display settings, book details and the shelf toolbar
    'Sounds': '소리', 'Sounds on': '소리 켜짐', 'Sounds off': '소리 꺼짐', 'Soft sounds on': '부드러운 효과음 켜짐',
    'Display': '화면', 'Theme': '테마', 'Light': '밝게', 'Dark': '어둡게', 'High contrast': '고대비',
    'High contrast is easiest to read on a projector or in a bright room.': '프로젝터나 밝은 교실에서는 고대비가 가장 잘 보입니다.',
    'Season': '계절', 'Standard': '기본', 'Auto by date': '날짜에 맞춰 자동', 'Spring': '봄', 'Summer': '여름', 'Autumn': '가을', 'Winter': '겨울', 'Holiday': '연말 축제',
    'A gentle seasonal colour. Auto by date changes it for you.': '은은한 계절 색입니다. 날짜에 맞춰 자동을 고르면 알아서 바뀝니다.',
    'Background effect': '배경 효과', 'On': '켜기', 'Off': '끄기',
    'Soft snow, petals or leaves behind the books. Only with a season chosen.': '책 뒤로 눈, 꽃잎, 낙엽이 천천히 내립니다. 계절을 고른 경우에만 나옵니다.',
    'Off on this computer, because it is set to show less motion.': '이 컴퓨터는 움직임 줄이기로 설정되어 있어 꺼져 있습니다.',
    'Books on the shelf': '책장 보기', 'Covers': '표지', 'List': '목록', 'Book size': '책 크기', 'Normal': '보통', 'Large': '크게',
    'Large covers and titles are easier to see from the back of the room.': '표지와 제목이 크면 교실 뒤에서도 잘 보입니다.',
    'Show covers': '표지로 보기', 'Show as a list': '목록으로 보기', 'Shelf view': '책장 보기', 'Shelves': '책꽂이',
    'Book details': '책 정보', 'Open book': '책 열기', 'Start from the beginning': '처음부터 보기', 'Last opened': '마지막으로 연 때',
    'Not opened yet': '아직 열지 않음', 'Search': '검색', '1 book': '책 1권',
    'Clear search': '검색 지우기', 'Try a different word, or clear the search to see every book.': '다른 단어로 찾아보거나, 검색을 지우고 모든 책을 보세요.',
    'No books on the Korean side yet': '한국어 쪽에 아직 책이 없습니다', 'Books you add on Manage books go on the Korean side.': '책 관리에서 추가한 책이 한국어 쪽에 들어갑니다.',
    'Add books here': '여기에서 책 추가', 'No books yet': '아직 책이 없습니다', 'Add your first book and it will show up here.': '첫 책을 추가하면 여기에 나옵니다.',
    'Add your first book': '첫 책 추가하기', 'Put a folder with a PDF inside the library folder, then refresh this page.': 'library 폴더에 PDF가 든 폴더를 넣고 이 페이지를 새로 고치세요.',
    'Books': '책', 'Videos': '영상', 'Audio': '오디오', 'Teacher resources': '교사 자료', 'Menu': '메뉴',
    'English': '영어', 'Korean': '한국어', 'English side': '영어', 'Korean side': '한국어',
    'Add a book': '책 추가', 'Manage books': '책 관리', 'Class tools': '수업 도구', 'Log out': '로그아웃',
    'Student link': '학생용 링크', 'Get the app': '앱 설치', 'Get the app for this smartboard': '이 전자칠판에 앱 설치', 'Download the app': '앱 다운로드', 'Connect the app': '앱 연결', 'Back to the bookshelf': '책장으로 돌아가기', 'Teacher log in': '교사 로그인', 'Copy link': '링크 복사', 'Copied': '복사됨',
    'Make a new link': '새 링크 만들기', 'Turn off': '끄기', 'Turn on': '켜기',
    'This page was opened as “localhost”, which phones cannot open. Open the bookshelf at this computer’s network address instead.': '이 페이지는 “localhost”로 열려 있어 휴대폰에서는 열 수 없습니다. 이 컴퓨터의 네트워크 주소로 책장을 여세요.',
    'This student link no longer works. Ask your teacher for the new link.': '이 학생용 링크는 더 이상 사용할 수 없습니다. 선생님께 새 링크를 받으세요.',
    'Bookshelf': '책장', 'Back to the bookshelf': '책장으로 돌아가기', 'Timer': '타이머', 'Name picker': '이름 뽑기',
    'Scoreboard': '점수판', 'Whiteboard': '화이트보드', 'Find a book': '책 찾기', 'Find a file': '파일 찾기',
    'Find a track': '트랙 찾기', 'Find a video': '영상 찾기', 'All': '전체', 'All books': '모든 책',
    'Can\u2019t reach the bookshelf computer.': '책장 컴퓨터에 연결할 수 없습니다.',
    'Check that it is on and on the network. Trying again...': '컴퓨터가 켜져 있고 네트워크에 연결되어 있는지 확인하세요. 다시 연결하는 중...',
    'Can\u2019t reach the bookshelf computer. Check that it is on, then try again.': '책장 컴퓨터에 연결할 수 없습니다. 컴퓨터가 켜져 있는지 확인한 뒤 다시 해 보세요.',
    'Connected again.': '다시 연결되었습니다.', 'Try now': '지금 연결', 'Try again': '다시 시도',
    'Continue where you left off': '이어서 보기', 'Pick a book to start': '책을 골라 시작하세요', 'Last page you were on': '마지막으로 본 페이지',
    'The books you open will show up here.': '최근에 연 책이 여기에 나옵니다.', 'Loading books...': '책을 불러오는 중...', 'Loading...': '불러오는 중...',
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

  // More of the site: pages, pop-ups, messages and the button editor.
  Object.assign(KO, {
    'Reader': '책 보기', 'Audio': '오디오', 'Add': '추가', 'Sound files': '소리 파일',
    'Position': '재생 위치', 'Continue': '이어서', 'just now': '방금', '1 hour ago': '1시간 전', 'Added': '추가됨', 'Add ...': '추가 ...',
    'Play': '재생', 'Not logged in': '로그인이 필요합니다', 'Please log in.': '로그인하세요.',
    'Show the buttons and menus in English': '버튼과 메뉴를 영어로 보기', 'Show the buttons and menus in Korean': '버튼과 메뉴를 한국어로 보기',
    'Which side of the bookshelf': '어느 책장', 'Teacher resources - ': '교사 자료 - ',
    'Add your first book': '첫 책 추가하기', 'No books yet.': '아직 책이 없습니다.',
    'No books yet. Add one above.': '아직 책이 없습니다. 위에서 추가하세요.', 'No books match your search.': '찾는 책이 없습니다.',
    'No books yet. Put a folder with a PDF inside the library folder, then refresh this page.': '아직 책이 없습니다. PDF가 든 폴더를 라이브러리 폴더에 넣고 이 페이지를 새로 고치세요.',
    'Add a book with sound files, or add audio above.': '소리 파일이 있는 책을 추가하거나 위에서 오디오를 추가하세요.',
    "Add some above, or put them in a book's video folder.": '위에서 추가하거나 책의 video 폴더에 넣으세요.',
    'Add worksheets, tests and other files above.': '학습지, 시험지 등 파일을 위에서 추가하세요.',
    'This track has a read-along video': '이 트랙에는 따라 읽기 영상이 있습니다', 'Open this page in the book': '책에서 이 페이지 열기',
    'The bookshelf was updated, but the program is still running the old version. Close the bookshelf window on the PC and start it again, then reload this page.': '책장이 업데이트되었지만 프로그램은 아직 예전 버전으로 실행 중입니다. PC에서 책장 창을 닫고 다시 시작한 뒤 이 페이지를 새로 고치세요.',
    'Word': '워드', 'PowerPoint': '파워포인트', 'Excel': '엑셀', 'Hangul': '한글', 'Sound': '소리', 'Zip': '압축 파일', 'Text': '텍스트', 'Picture': '그림', 'PDF': 'PDF',

    'Tests': '시험지', 'Find a test': '시험지 찾기', 'Add tests': '시험지 추가', 'View': '열어 보기', 'Print': '인쇄',
    'Getting ready...': '준비 중...', 'No tests yet.': '아직 시험지가 없습니다.',
    'Add tests above, or put a "Tests" folder in a zip and drop it on Manage books.': '위에서 시험지를 추가하거나, zip에 "Tests" 폴더를 넣어 책 관리에 놓으세요.',
    'Add worksheets and other files above.': '학습지 등 파일을 위에서 추가하세요.',
    'Clear page': '페이지 지우기', 'Typing boxes': '입력 칸', 'Show or hide the boxes for typing answers': '정답 입력 칸 보이기/숨기기',
    'Zoom in (or pinch with two fingers)': '확대 (두 손가락으로 벌려도 됩니다)', 'Zoom out (or pinch with two fingers)': '축소 (두 손가락으로 오므려도 됩니다)',
    // Class tools
    'Go on': '계속', 'New class': '새 반', 'Pick a name': '이름 뽑기', 'No repeats': '중복 없이', 'One name on each line': '한 줄에 한 명씩',
    'Delete class': '반 삭제', 'Class': '반', 'Class name': '반 이름', 'Add team': '팀 추가', 'Remove team': '팀 빼기',
    'Reset scores': '점수 초기화', 'Team': '팀', 'Colour': '색', 'Thin': '얇게', 'Medium': '보통', 'Thick': '굵게',
    'Blank': '빈 칸', 'Lines': '줄', 'Grid': '모눈', '4 lines': '4줄', "Time's up!": '시간 끝!', 'Stop': '멈춤', 'Pause timer': '일시정지',

    // Uploads
    'The connection was lost during the upload.': '올리는 중에 연결이 끊어졌습니다.', 'Failed': '실패', 'Done!': '완료!',
    'The upload was interrupted.': '올리기가 중단되었습니다.',

    // Manage books
    "The bookshelf can't save files in the library folder right now.": '지금은 책장이 라이브러리 폴더에 파일을 저장할 수 없습니다.',
    'On a Synology NAS with Container Manager, remove': 'Synology NAS의 Container Manager에서는 docker-compose.yml의',
    'from the': '를', 'volumes': 'volumes',
    'line in docker-compose.yml and build the project again. On a Windows PC, check that the library folder is not read-only and that this PC can change files in it.': '줄에서 지운 뒤 프로젝트를 다시 빌드하세요. Windows PC에서는 라이브러리 폴더가 읽기 전용이 아닌지, 이 PC가 그 폴더의 파일을 바꿀 수 있는지 확인하세요.',
    'Use this for ready-made book zips, such as': '이미 만들어진 책 zip 파일에 쓰세요. 예:',
    '. Each book in the zip is a folder with its PDF, book.json, and audio and video folders. A book that is already on the shelf is updated: its files are replaced by the ones in the zip, and the old book.json is kept as book.json.bak.': '. zip 안의 책마다 PDF, book.json, audio·video 폴더가 든 폴더가 있어야 합니다. 이미 책장에 있는 책은 zip의 파일로 바뀌고, 예전 book.json은 book.json.bak으로 남습니다.',
    'Drop books here, or choose a folder': '여기에 책을 놓거나 폴더를 고르세요', 'Subtitle': '부제', 'Details': '자세히', 'Add files': '파일 추가',
    'Or a folder': '또는 폴더', 'No PDF yet': '아직 PDF 없음', 'Check book.json': 'book.json 확인', 'New book': '새 책',
    'Open it': '책을 열어', 'to add play buttons with the Buttons tool.': '버튼 편집으로 재생 버튼을 넣으세요.', 'The book is on the shelf.': '책이 책장에 들어갔습니다.',
    'Some files were not saved (see above). You can add them again from the list of books below.': '저장되지 않은 파일이 있습니다(위 참고). 아래 책 목록에서 다시 추가할 수 있습니다.',
    'No book was found. Each book needs its PDF.': '책을 찾지 못했습니다. 책마다 PDF가 있어야 합니다.',
    "No book was found in what you dropped. Drop a folder that has the book's PDF in it, or a zip file.": '놓은 것에서 책을 찾지 못했습니다. 책 PDF가 든 폴더나 zip 파일을 놓으세요.',
    'Several PDFs were dropped without folders. Put each book in its own folder and drop the folders instead.': 'PDF 여러 개가 폴더 없이 놓였습니다. 책마다 폴더를 만들어 폴더를 놓으세요.',
    'That is too much to add in one go. Drop fewer books at a time.': '한 번에 넣기에 너무 많습니다. 책을 조금씩 나눠서 놓으세요.',
    "Sound and video files go into the book's audio and video folders. When you choose a folder, its sub-folders are kept (for example": '소리·영상 파일은 책의 audio·video 폴더에 들어갑니다. 폴더를 고르면 안의 폴더가 그대로 유지되고(예:',
    ') and files with the same name are replaced, so play buttons that were waiting for a file start working. A PDF replaces the book\'s PDF, and a picture becomes the cover.': ') 같은 이름의 파일은 바뀌어서, 파일을 기다리던 재생 버튼이 작동합니다. PDF는 책 PDF를 바꾸고, 그림은 표지가 됩니다.',
    'Only teachers can manage books. Log in with the teacher password.': '선생님만 책을 관리할 수 있습니다. 교사 비밀번호로 로그인하세요.',
    'Korean side.': '한국어 책장.', 'English side.': '영어 책장.',
    "Books you add here go on the Korean teachers' side. Tap English at the top to manage the English books.": '여기에서 추가한 책은 한국어 선생님 책장에 들어갑니다. 영어 책을 관리하려면 위의 영어를 누르세요.',
    "Books you add here go on the English side. Tap Korean at the top to manage the Korean teachers' books.": '여기에서 추가한 책은 영어 책장에 들어갑니다. 한국어 선생님 책을 관리하려면 위의 한국어를 누르세요.',
    'updated': '업데이트됨', 'added': '추가됨', 'not added.': '추가 안 됨.',

    // Reader: button editor, answers, notes and the contents drawer
    'Drag': '끌기', 'New play button': '새 재생 버튼', 'Web link': '웹 링크', 'Upload a sound file from this computer': '이 컴퓨터에서 소리 파일 올리기',
    'Upload a video from this computer': '이 컴퓨터에서 영상 올리기', 'Answers (only teachers see these)': '정답 (선생님만 보입니다)',
    'Draw answer boxes on the page': '페이지에 정답 칸 그리기', 'Web address': '웹 주소',
    'Text on the button (for example a track number like 1.05)': '버튼 글자 (예: 트랙 번호 1.05)', 'Name shown in the player (optional)': '플레이어에 보일 이름 (선택)',
    'Test': '시험 재생', 'Next box gets:': '다음 칸에 들어갈 정답:', 'Answer in the selected box:': '선택한 칸의 정답:',
    'New button': '새 버튼', 'Change button': '버튼 바꾸기', 'Choose a file...': '파일을 고르세요...', 'No files yet. Upload one below.': '아직 파일이 없습니다. 아래에서 올리세요.',
    'No answer boxes yet: the answers show in a box at the bottom.': '아직 정답 칸이 없습니다. 정답은 아래 상자에 보입니다.',
    'The upload did not work.': '올리기가 되지 않았습니다.', 'The upload did not work. Check the connection and try again.': '올리기가 되지 않았습니다. 연결을 확인하고 다시 해 보세요.',
    'Choose a file first.': '먼저 파일을 고르세요.', 'Playing... (tap Test again after changing the file)': '재생 중... (파일을 바꾸면 시험 재생을 다시 누르세요)',
    'Type a web address that starts with https://': 'https:// 로 시작하는 웹 주소를 입력하세요', 'Type the answers first.': '먼저 정답을 입력하세요.',
    'Choose a file, or upload one.': '파일을 고르거나 올리세요.', 'Drag the box to move it, or its corner to resize it.': '칸을 끌어 옮기고, 모서리를 끌어 크기를 바꾸세요.',
    'Type the answers first, then draw their boxes.': '정답을 먼저 입력한 뒤 칸을 그리세요.',
    'Tap the page where a new play button should go. Drag a button to move it. Tap a button to change it.': '새 재생 버튼을 넣을 곳을 누르세요. 버튼을 끌면 옮겨지고, 누르면 바꿀 수 있습니다.',
    'Drag a box around the activity you want to show big.': '크게 보여 줄 활동을 네모로 감싸세요.', 'in the toolbar to see the whole page again.': '을 누르면 페이지 전체가 다시 보입니다.', 'Tap': '도구 막대에서',
    'Make smaller or bigger': '작게 또는 크게', 'Delete note': '메모 삭제', 'Type a note': '메모를 쓰세요', 'Delete this box': '이 칸 삭제',
    'This book has no unit list yet. Use the Pages tab to find a page.': '이 책에는 아직 단원 목록이 없습니다. 페이지 탭에서 찾으세요.',
    'No bookmarks yet. Tap the bookmark at the top of the screen to keep a page here.': '아직 책갈피가 없습니다. 화면 위의 책갈피를 누르면 여기에 페이지가 저장됩니다.',
    'This browser is out of space for saving drawings.': '이 브라우저에 그림을 저장할 공간이 부족합니다.', 'Could not open the PDF:': 'PDF를 열 수 없습니다:',
    'Could not play the audio:': '오디오를 재생할 수 없습니다:', 'Tap for ✓ or ✗': '눌러서 ✓ 또는 ✗', 'Tap to circle': '눌러서 동그라미',
    'Line size': '선 굵기', 'Track': '트랙', 'Write about you': '자기 소개 쓰기', 'Buttons': '버튼',

    // Teachers
    'There is already a teacher with this name.': '같은 이름의 선생님이 이미 있습니다.', 'There are already 60 teachers.': '선생님이 이미 60명입니다.',
    'This teacher is not on the list any more.': '이 선생님은 이제 목록에 없습니다.', 'No teacher is chosen.': '선택된 선생님이 없습니다.',
    'Too many wrong tries. Please wait 10 minutes.': '틀린 횟수가 너무 많습니다. 10분 뒤에 다시 하세요.', 'That password is not right.': '비밀번호가 맞지 않습니다.',
    'That teacher password is not right.': '교사 비밀번호가 맞지 않습니다.', 'Too much saved for this teacher.': '이 선생님의 저장 내용이 너무 많습니다.',

    // Server messages
    'Book not found.': '책을 찾을 수 없습니다.', 'File not found.': '파일을 찾을 수 없습니다.', 'Unknown file.': '알 수 없는 파일입니다.', 'Unknown section.': '알 수 없는 메뉴입니다.',
    'No books were found in this zip. Each book needs a folder with a PDF inside.': '이 zip에서 책을 찾지 못했습니다. 책마다 PDF가 든 폴더가 있어야 합니다.',
    'Only teachers can change books.': '선생님만 책을 바꿀 수 있습니다.', 'Please choose a .zip file.': '.zip 파일을 고르세요.',
    'Please choose a PDF, a picture (JPG or PNG), an MP3 (sound) or an MP4 (video) file.': 'PDF, 그림(JPG, PNG), MP3(소리), MP4(영상) 파일을 고르세요.',
    'Please type the book title.': '책 제목을 입력하세요.', 'No buttons were sent.': '버튼이 전송되지 않았습니다.',
    'book.json has a mistake in it, so it was not changed. Fix it first.': 'book.json에 오류가 있어 바꾸지 않았습니다. 먼저 고치세요.',
    'book.json has a mistake in it. Fix it first.': 'book.json에 오류가 있습니다. 먼저 고치세요.',
    'Reset all': '모두 초기화', 'Undo': '되돌리기', 'Search cleared': '검색을 지웠습니다',
    'Showing all books again': '모든 책을 다시 보여 줍니다', 'Change undone': '변경을 되돌렸습니다',
    // Today's lesson and keyboard shortcuts
    "Today's lesson": '오늘의 수업', 'to open': '키로 열기', 'Unpin': '고정 해제',
    "Pin to Today's lesson": '오늘의 수업에 고정', "Unpin from Today's lesson": '오늘의 수업에서 고정 해제',
    "Today's lesson cleared": '오늘의 수업을 비웠습니다', "Today's lesson holds 9 books. Unpin one first.": '오늘의 수업에는 9권까지 넣을 수 있습니다. 먼저 한 권을 빼세요.',
    'Keyboard shortcuts': '키보드 단축키', 'Everywhere': '모든 화면', 'Search, even while typing in another box': '검색 (다른 칸에 입력하는 중에도)',
    'Close the top drawer or menu': '맨 위의 창이나 메뉴 닫기', 'Show these shortcuts': '이 단축키 보기',
    "Open a book from Today's lesson": '오늘의 수업에서 책 열기', 'In the search box: open the first book found': '검색 칸에서: 처음 찾은 책 열기',
    'In the search box: move to the books': '검색 칸에서: 책 목록으로 이동', 'Move between books': '책 사이 이동',
    'Pin or unpin the selected book': '선택한 책 고정 또는 해제', 'Details of the selected book': '선택한 책 정보',
    'Close the top drawer or menu, then clear the search, then show all books': '창이나 메뉴 닫기, 그다음 검색 지우기, 그다음 모든 책 보기',
    'Shortcuts never fire while you type in a box.': '칸에 글자를 입력하는 동안에는 단축키가 작동하지 않습니다.',
  });

  // Text that has a part which changes, such as a name or a number.
  const KO_PATTERNS = [
    [/^Switch teacher \((.+)\)$/, '선생님 바꾸기 ($1)'],
    [/^Teacher resources: (.+)$/, '교사 자료: $1'],
    [/^Tests: (.+)$/, '시험지: $1'],
    [/^Getting (\d+) files? ready$/, '파일 $1개 준비 중'],
    [/^Uploading (.+)$/, '$1 올리는 중'],
    [/^Unit (\d+)$/, '$1단원'],
    [/^p\. (\d+)$/, '$1쪽'],
    [/^(\d+) books$/, '책 $1권'],
    [/^Showing (\d+) of (\d+) books$/, '책 $2권 중 $1권'],
    [/^Saved "(.+)"$/, '"$1" 저장됨'],
    [/^Continue on page (\d+)$/, '$1쪽부터 이어서 보기'],
    [/^Details: (.+)$/, '자세히: $1'],
    [/^Pin to Today's lesson: (.+)$/, '오늘의 수업에 고정: $1'],
    [/^Unpin from Today's lesson: (.+)$/, '오늘의 수업에서 고정 해제: $1'],
    [/^Unpin: (.+)$/, '고정 해제: $1'],
    [/^Unpinned (.+)$/, '고정 해제함: $1'],
    [/^Pinned to Today's lesson \(key (\d)\)$/, '오늘의 수업에 고정함 ($1번 키)'],
    [/^For example: (.+)$/, '예: $1'],
    [/^Hello, (.+)$/, '안녕하세요, $1'],
    [/^(\d+) minutes ago$/, '$1분 전'],
    [/^(\d+) hours ago$/, '$1시간 전'],
    [/^(\d+) days ago$/, '$1일 전'],
    [/^Page (.+) · (.+)$/, '$1쪽 · $2'],
    [/^Page (\S+)$/, '$1쪽'],
    [/^(\d+) of (\d+) names left$/, '$2명 중 $1명 남음'],
    [/^Team ([A-Z])$/, '$1팀'],
    [/^Upload failed \((\d+)\)$/, '올리기 실패 ($1)'],
    [/^Missing file: (.+)$/, '없는 파일: $1'],
    [/^This button's file is missing: (.+)\. Tap Buttons in the toolbar, then tap this button to upload or choose the file\.$/, '이 버튼의 파일이 없습니다: $1. 도구 막대의 버튼 편집을 누르고 이 버튼을 눌러 파일을 올리거나 고르세요.'],
    [/^Answer (\d+)$/, '정답 $1'],
    [/^Answers (.+)$/, '정답 $1'],
    [/^(\d+) answer box(?:es)? on the page\.$/, '페이지에 정답 칸 $1개.'],
    [/^Uploaded (.+)\.$/, '$1 올림.'],
    [/^Drag on page (\S+) to draw a box over a blank \(or just tap\)\. Then fix the text if needed\.$/, '$1쪽에서 빈칸 위로 끌어 칸을 그리세요(또는 누르기만 해도 됩니다). 필요하면 글자를 고치세요.'],
    [/^This answer button is on page (\S+)\. Draw its boxes there\.$/, '이 정답 버튼은 $1쪽에 있습니다. 거기에 칸을 그리세요.'],
    [/^Change (.+)$/, '$1 바꾸기'],
    [/^New PIN for (.+)$/, '$1 새 PIN'],
    [/^Tap again to remove (.+) and their saved things$/, '한 번 더 누르면 $1 선생님과 저장된 내용이 삭제됩니다'],
    [/^(\d+) sound files?$/, '소리 파일 $1개'],
    [/^(\d+) video files?$/, '영상 파일 $1개'],
    [/^(\d+) play buttons?$/, '재생 버튼 $1개'],
    [/^(\d+) other files? (?:was|were) left out \(only PDFs, pictures, sound, video and book\.json are used\)\.$/, '다른 파일 $1개는 빠졌습니다(PDF, 그림, 소리, 영상, book.json만 씁니다).'],
    [/^: (updated|added) \((\d+) files?\)\.$/, (m, a, n) => `: ${a === 'updated' ? '업데이트됨' : '추가됨'} (파일 ${n}개).`],
    [/^: added \((\d+) files?\)\.$/, ': 추가됨 (파일 $1개).'],
    [/^: not added\. (.+)$/, ': 추가 안 됨. $1'],
    [/^"(.+)" was removed from the shelf\. It is kept in the #deleted folder inside the library, in case you need it back\.$/, '"$1" 책을 책장에서 뺐습니다. 다시 필요할 때를 위해 라이브러리의 #deleted 폴더에 보관됩니다.'],
    [/^This zip could not be opened: (.+)$/, '이 zip을 열 수 없습니다: $1'],
    [/^(Audio|Videos|Teacher resources|Tests|Who's teaching\?|Manage books|Bookshelf|Log in) - (.+)$/, (m, a, s) => `${KO[a] || a} - ${s}`],
    [/^(\d+) sound files? · (\d+) videos? · (\d+) buttons?$/, '소리 $1 · 영상 $2 · 버튼 $3'],
    [/^Unit (\d+) · (.+)$/, '$1단원 · $2'],
    [/^Level (\S+)$/, '레벨 $1'],
    [/^(\+?\d+) min$/, '$1분'],
    [/^([+-]\d+)s$/, '$1초'],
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
    const raw = text.trim();
    if (!raw) return text;
    // Text written over several lines in the page: treat line breaks and indents as one space.
    const key = raw.replace(/\s+/g, ' ');
    let out = KO[key];
    if (out === undefined) {
      for (const [re, rep] of KO_PATTERNS) if (re.test(key)) { out = key.replace(re, rep); break; }
    }
    if (out === undefined) out = bySentence(key);
    if (out === undefined) return text;
    return text.replace(raw, out);
  }
  function one(k) {
    if (KO[k] !== undefined) return KO[k];
    for (const [re, rep] of KO_PATTERNS) if (re.test(k)) return k.replace(re, rep);
    return undefined;
  }
  // Messages made of several sentences put together: translate each sentence.
  function bySentence(key) {
    const parts = key.split(/(?<=[.!?])\s+(?=[A-Z"(])/);
    if (parts.length < 2) return undefined;
    const done = parts.map(one);
    return done.every((d) => d !== undefined) ? done.join(' ') : undefined;
  }

  // Leave the books themselves (pages, buttons on pages, notes) and anything typed in alone.
  const SKIP = 'script, style, textarea, input, [contenteditable], .page, .hotspot, .note, .no-translate, .ct-name';
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  // Search boxes and other fields still get their hint text (placeholder) translated.
  const SKIP_ALL = '.page, .hotspot, .note, .no-translate, .ct-name';

  function fixElement(el) {
    if (!el.closest) return;
    if (el.closest(SKIP_ALL)) return;
    if (el.closest(SKIP) && !el.matches('input, textarea')) return;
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
  // Page titles (the browser tab) change after the page loads, so keep them in Korean too.
  const fixTitle = () => { const k = toKo(document.title); if (k !== document.title) document.title = k; };
  fixTitle();
  const titleEl = document.querySelector('title');
  if (titleEl) new MutationObserver(fixTitle).observe(titleEl, { childList: true, characterData: true, subtree: true });
})();
