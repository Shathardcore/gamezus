// Тексты на трёх языках. Порядок в строках таблицы: русский, украинский, английский.
// Формы числа разделены «|»: один, несколько, много (в английском две формы).

export const LANGS = { ru: 'RU', uk: 'UA', en: 'EN' };
const ORDER = Object.keys(LANGS);

const TEXT = {
  // главная
  lead: ['Угадай игру раньше друзей', 'Вгадай гру раніше за друзів', 'Name that game before your friends do'],
  issue: ['Викторина по играм', 'Вікторина про ігри', 'The video game quiz'],
  language: ['Язык', 'Мова', 'Language'],
  sound: ['Звук', 'Звук', 'Sound'],
  steamLogin: ['Войти через Steam', 'Увійти через Steam', 'Sign in through Steam'],
  profileLink: ['Или ссылка на профиль Steam', 'Або посилання на профіль Steam', 'Or a link to your Steam profile'],
  connect: ['Подключить', 'Підключити', 'Connect'],
  playAsGuest: ['Играть без Steam', 'Грати без Steam', 'Play without Steam'],
  privacy: ['Список игр и номер профиля Steam хранятся в этом браузере. В комнате их получает браузер ведущего.', 'Список ігор і номер профілю Steam зберігаються в цьому браузері. У кімнаті їх отримує браузер ведучого.', 'Your game list and Steam profile number are stored in this browser. In a room, the host’s browser receives them.'],
  legal: ['Данные предоставлены Steam и IGDB «как есть». Игра не связана с Valve.', 'Дані надано Steam та IGDB «як є». Гра не повʼязана з Valve.', 'Data is provided by Steam and IGDB “as is”. This game is not affiliated with Valve.'],
  yourName: ['Имя', 'Імʼя', 'Name'],
  player: ['Игрок', 'Гравець', 'Player'],
  pickSprite: ['Выбрать монстрика', 'Обрати монстрика', 'Choose a monster'],
  sprite: ['Монстрик {n}', 'Монстрик {n}', 'Monster {n}'],
  createRoom: ['Создать комнату', 'Створити кімнату', 'Create room'],
  playSolo: ['Играть одному', 'Грати наодинці', 'Play solo'],
  roomCode: ['Код комнаты', 'Код кімнати', 'Room code'],
  join: ['Войти', 'Увійти', 'Join'],
  fromSteam: ['{n} игра из Steam|{n} игры из Steam|{n} игр из Steam', '{n} гра зі Steam|{n} гри зі Steam|{n} ігор зі Steam', '{n} game from Steam|{n} games from Steam'],
  refresh: ['Обновить игры', 'Оновити ігри', 'Refresh games'],
  leaveSteam: ['Выйти из Steam', 'Вийти зі Steam', 'Sign out of Steam'],
  logout: ['Выйти', 'Вийти', 'Sign out'],
  connectSteam: ['Подключить Steam', 'Підключити Steam', 'Connect Steam'],
  back: ['Назад', 'Назад', 'Back'],
  loadingLibrary: ['Листаю твою библиотеку', 'Гортаю твою бібліотеку', 'Browsing your library'],
  notConnected: ['Вход через Steam ещё не настроен. Пока можно играть без него.', 'Вхід через Steam ще не налаштовано. Поки можна грати без нього.', 'Steam sign-in is not set up yet. You can play without it for now.'],
  loginFailed: ['Steam не подтвердил вход. Попробуй ещё раз.', 'Steam не підтвердив вхід. Спробуй ще раз.', 'Steam did not confirm the sign-in. Try again.'],
  noProfile: ['Такого профиля нет. Проверь ссылку.', 'Такого профілю немає. Перевір посилання.', 'No such profile. Check the link.'],
  private: ['Список игр скрыт. В Steam открой «Изменить профиль», «Приватность» и поставь «Доступ к игровой информации»: «Открытый».', 'Список ігор приховано. У Steam відкрий «Редагувати профіль», «Приватність» і постав «Подробиці гри»: «Загальнодоступно».', 'Your game list is hidden. In Steam open Edit Profile, Privacy Settings and set Game details to Public.'],
  noGames: ['В этом профиле нет игр', 'У цьому профілі немає ігор', 'This profile has no games'],
  busy: ['Steam просит подождать. Попробуй через минуту.', 'Steam просить зачекати. Спробуй за хвилину.', 'Steam is busy. Try again in a minute.'],
  steamDown: ['Steam не отвечает. Попробуй чуть позже.', 'Steam не відповідає. Спробуй трохи пізніше.', 'Steam is not responding. Try again later.'],
  // связь
  entering: ['Захожу в комнату', 'Заходжу в кімнату', 'Joining the room'],
  creating: ['Создаю комнату', 'Створюю кімнату', 'Creating a room'],
  needName: ['Напиши имя', 'Напиши імʼя', 'Enter your name'],
  needCode: ['В коде 5 знаков', 'У коді 5 знаків', 'The code has 5 characters'],
  reconnecting: ['Связь пропала, подключаюсь снова', 'Звʼязок зник, підключаюся знову', 'Connection lost, reconnecting'],
  roomFull: ['Комната заполнена', 'Кімната заповнена', 'The room is full'],
  roomFailed: ['Комната не создалась. Проверь интернет.', 'Кімната не створилась. Перевір інтернет.', 'Could not create a room. Check your connection.'],
  hostUnreachable: ['Не получилось соединиться. Попробуй другую сеть.', 'Не вдалося зʼєднатися. Спробуй іншу мережу.', 'Could not connect. Try another network.'],
  oldVersion: ['Версии игры разные. Обновите страницу.', 'Версії гри різні. Оновіть сторінку.', 'Game versions differ. Reload the page.'],
  install: ['Установить приложение', 'Встановити застосунок', 'Install app'],
  installFailed: ['Не получилось. Попробуй в меню браузера: «Трансляция, сохранение и отправка», затем «Установить страницу как приложение»', 'Не вийшло. Спробуй у меню браузера: «Трансляція, збереження й надсилання», потім «Установити сторінку як додаток»', 'That did not work. Try the browser menu: Cast, save and share, then Install page as app'],
  installSteps: ['Нажми «Поделиться», затем «На экран „Домой“»', 'Натисни «Поширити», потім «На початковий екран»', 'Tap Share, then Add to Home Screen'],
  roomClosed: ['Ведущий закрыл комнату', 'Ведучий закрив кімнату', 'The host closed the room'],
  backToRoom: ['Вернуться в комнату {code}', 'Повернутися в кімнату {code}', 'Return to room {code}'],
  roomNotFound: ['Комната не найдена. Проверь код.', 'Кімнату не знайдено. Перевір код.', 'Room not found. Check the code.'],
  hostLeft: ['Ведущий вышел из игры', 'Ведучий вийшов із гри', 'The host left the game'],
  otherTab: ['Игра открыта в другой вкладке', 'Гру відкрито в іншій вкладці', 'The game is open in another tab'],
  // комната
  invite: ['Пригласить', 'Запросити', 'Invite'],
  inviteText: ['Заходи играть в Gamezus', 'Заходь грати в Gamezus', 'Join me in Gamezus'],
  linkCopied: ['Ссылка скопирована', 'Посилання скопійовано', 'Link copied'],
  copyLink: ['Скопируй ссылку:', 'Скопіюй посилання:', 'Copy the link:'],
  solo: ['Игра одному', 'Гра наодинці', 'Solo game'],
  quit: ['Выйти на главную?', 'Вийти на головну?', 'Leave for the home page?'],
  quitHost: ['Комната живёт в этой вкладке, поэтому закроется для всех.', 'Кімната живе в цій вкладці, тому закриється для всіх.', 'The room lives in this tab, so it will close for everyone.'],
  quitSolo: ['Очки этой партии не сохранятся.', 'Очки цієї партії не збережуться.', 'Your points in this game will be lost.'],
  quitEndless: ['Партия закончится, очки пойдут в рекорд.', 'Партія закінчиться, очки підуть у рекорд.', 'The game will end, and your points will count towards the record.'],
  quitGuest: ['Вернуться можно по коду {code}.', 'Повернутися можна за кодом {code}.', 'You can come back with code {code}.'],
  stay: ['Остаться', 'Залишитися', 'Stay'],
  toHome: ['На главную', 'На головну', 'Home'],
  mode: ['Режим', 'Режим', 'Mode'],
  shot: ['Скриншот', 'Скриншот', 'Screenshot'],
  shotAbout: ['Угадай игру по кадру', 'Вгадай гру за кадром', 'Name the game from one frame'],
  zoom: ['Зум', 'Зум', 'Zoom'],
  zoomAbout: ['Кусочек кадра отдаляется', 'Шматочок кадру віддаляється', 'A tiny detail slowly zooms out'],
  pixels: ['Проявка', 'Проявка', 'Pixels'],
  pixelsAbout: ['Обложка из крупных пикселей', 'Обкладинка з великих пікселів', 'The cover starts as big pixels'],
  hours: ['Кто наиграл больше', 'Хто награв більше', 'Most hours'],
  hoursAbout: ['Угадай, у кого больше часов. От 3 игроков', 'Вгадай, у кого більше годин. Від 3 гравців', 'Guess who played it most. 3+ players'],
  trophies: ['У кого больше ачивок', 'У кого більше ачивок', 'Most achievements'],
  trophiesAbout: ['Угадай, кто открыл больше. От 3 игроков', 'Вгадай, хто відкрив більше. Від 3 гравців', 'Guess who unlocked the most. 3+ players'],
  clues: ['По ачивкам', 'За ачивками', 'By achievements'],
  cluesAbout: ['Угадай игру по трём ачивкам', 'Вгадай гру за трьома ачивками', 'Name the game from three achievements'],
  source: ['Игры', 'Ігри', 'Games'],
  ours: ['Наши', 'Наші', 'Ours'],
  mine: ['Мои', 'Мої', 'Mine'],
  hits: ['Хиты Steam', 'Хіти Steam', 'Steam hits'],
  world: ['Все платформы', 'Усі платформи', 'All platforms'],
  duel: ['Дуэль', 'Дуель', 'Duel'],
  duelAbout: ['На вылет: не угадал, теряешь сердечко', 'На виліт: не вгадав, втрачаєш сердечко', 'Knockout: miss a game, lose a heart'],
  howToPlay: ['Как играть', 'Як грати', 'How to play'],
  calm: ['Без таймера', 'Без таймера', 'No timer'],
  roundsAbout: ['На время, выбранное число раундов. Три попытки на игру', 'На час, вибрана кількість раундів. Три спроби на гру', 'Against the clock for a set number of rounds. Three tries per game'],
  calmAbout: ['Четыре попытки на игру, каждый промах открывает подсказку. Играешь, пока не кончатся 3 сердечка', 'Чотири спроби на гру, кожен промах відкриває підказку. Граєш, доки не скінчаться 3 сердечка', 'Four tries per game, and every miss reveals more. Play until you lose all 3 hearts'],
  tiles: ['Кусочки', 'Шматочки', 'Pieces'],
  tilesCalm: ['Картинка размыта, промах открывает кусочки', 'Картинка розмита, промах відкриває шматочки', 'The picture is blurred, a miss opens pieces'],
  zoomCalm: ['Промах отдаляет картинку', 'Промах віддаляє картинку', 'A miss zooms the picture out'],
  pixelsCalm: ['Промах делает пиксели мельче', 'Промах робить пікселі дрібнішими', 'A miss makes the pixels smaller'],
  cluesCalm: ['Промах открывает ещё одну ачивку', 'Промах відкриває ще одну ачивку', 'A miss reveals one more achievement'],
  pictures: ['Картинки', 'Картинки', 'Pictures'],
  mix: ['Вперемешку', 'Упереміш', 'Mixed'],
  shots: ['Скриншоты', 'Скриншоти', 'Screenshots'],
  covers: ['Обложки', 'Обкладинки', 'Covers'],
  openHint: ['Подсказка за попытку', 'Підказка за спробу', 'Hint for a try'],
  clueOnMiss: ['Откроется после промаха', 'Відкриється після промаху', 'Opens after a miss'],
  endless: ['Бесконечная', 'Нескінченна', 'Endless'],
  endlessAbout: ['На время, пока не кончатся 3 сердечка. Три попытки на игру', 'На час, доки не скінчаться 3 сердечка. Три спроби на гру', 'Against the clock until you lose all 3 hearts. Three tries per game'],
  hearts: ['Сердечки', 'Сердечка', 'Hearts'],
  heartsLeft: ['Сердечек: {n}', 'Сердечок: {n}', 'Hearts: {n}'],
  needRival: ['Для дуэли нужен хотя бы ещё один игрок', 'Для дуелі потрібен хоча б ще один гравець', 'A duel needs at least one more player'],
  lastHearts: ['Промахнулись все, последние сердечки остаются', 'Схибили всі, останні сердечка лишаються', 'Everyone missed, so the last hearts stay'],
  youAreOut: ['Сердечки кончились, теперь ты зритель', 'Сердечка скінчилися, тепер ти глядач', 'You are out, just watch'],
  watching: ['Идёт дуэль. Ты сыграешь в следующей', 'Триває дуель. Ти зіграєш у наступній', 'A duel is on. You will play in the next one'],
  roundN: ['Раунд {n}', 'Раунд {n}', 'Round {n}'],
  hard: ['Хард', 'Хард', 'Hard'],
  hardAbout: ['Без подсказок: название пишешь сам', 'Без підказок: назву пишеш сам', 'No suggestions: type the title yourself'],
  rounds: ['Раунды', 'Раунди', 'Rounds'],
  secondsToAnswer: ['Секунды', 'Секунди', 'Seconds'],
  start: ['Начать игру', 'Почати гру', 'Start game'],
  waitStart: ['Игру начнёт {name}', 'Гру почне {name}', '{name} will start the game'],
  players: ['Игроки', 'Гравці', 'Players'],
  records: ['Мои рекорды', 'Мої рекорди', 'My records'],
  notYet: ['ещё нет', 'ще немає', 'none yet'],
  you: ['ты', 'ти', 'you'],
  host: ['ведущий', 'ведучий', 'host'],
  noSteam: ['без Steam', 'без Steam', 'no Steam'],
  games: ['{n} игра|{n} игры|{n} игр', '{n} гра|{n} гри|{n} ігор', '{n} game|{n} games'],
  seats: ['Ещё {n} место|Ещё {n} места|Ещё {n} мест', 'Ще {n} місце|Ще {n} місця|Ще {n} місць', '{n} more seat|{n} more seats'],
  needGames: ['Игр из Steam мало. Подключите профиль или выберите другой список игр.', 'Ігор зі Steam замало. Підключіть профіль або оберіть інший список ігор.', 'Not enough Steam games. Connect a profile or pick another game list.'],
  needOwners: ['Для этого режима нужны {n} игрока со Steam', 'Для цього режиму потрібні {n} гравці зі Steam', 'This mode needs {n} players with Steam'],
  needAwards: ['Steam показывает ачивки меньше чем у {n} игроков. Проверьте приватность профилей.', 'Steam показує ачивки менш ніж у {n} гравців. Перевірте приватність профілів.', 'Steam shows achievements for fewer than {n} players. Check your profile privacy.'],
  noClues: ['Не нашлось игр с подходящими ачивками. Попробуй другой список игр.', 'Не знайшлося ігор із відповідними ачивками. Спробуй інший список ігор.', 'No games with suitable achievements. Try another game list.'],
  needHours: ['Steam не показывает ваши часы. Проверьте приватность профилей.', 'Steam не показує ваші години. Перевірте приватність профілів.', 'Steam is not showing your hours. Check your profile privacy.'],
  noPictures: ['Картинки не нашлись. Проверь интернет.', 'Картинки не знайшлися. Перевір інтернет.', 'No pictures found. Check your connection.'],
  shortGame: ['Игры закончились раньше раундов', 'Ігри закінчилися раніше за раунди', 'The games ran out before the rounds did'],
  // раунд
  roundOf: ['Раунд {n} из {total}', 'Раунд {n} з {total}', 'Round {n} of {total}'],
  loadingRound: ['Загрузка', 'Завантаження', 'Loading'],
  collecting: ['Собираю игры', 'Збираю ігри', 'Collecting games'],
  whatGame: ['Что за игра?', 'Що за гра?', 'What game is this?'],
  whoUnlocked: ['У кого больше ачивок?', 'У кого більше ачивок?', 'Who unlocked the most?'],
  whoPlayed: ['Кто наиграл больше?', 'Хто награв більше?', 'Who played it most?'],
  picture: ['Кадр из загаданной игры', 'Кадр із загаданої гри', 'A picture from the mystery game'],
  pictureFailed: ['Картинка не загрузилась', 'Картинка не завантажилась', 'The picture did not load'],
  right: ['Точно!', 'Точно!', 'Correct!'],
  typeName: ['Начни вводить название', 'Почни вводити назву', 'Start typing the title'],
  typeFull: ['Напиши название', 'Напиши назву', 'Type the title'],
  hints: ['Подсказки', 'Підказки', 'Suggestions'],
  noHints: ['Такой игры в списке нет', 'Такої гри в списку немає', 'No such game on the list'],
  pickHint: ['Выбери игру из подсказок', 'Вибери гру з підказок', 'Pick a game from the suggestions'],
  triesLeft: ['Попыток: {n}', 'Спроб: {n}', 'Tries: {n}'],
  missedTry: ['Мимо. Попыток осталось: {n}', 'Повз. Спроб лишилося: {n}', 'Wrong. Tries left: {n}'],
  sameSeries: ['та же серия', 'та сама серія', 'same series'],
  otherSeries: ['другая серия', 'інша серія', 'different series'],
  giveUp: ['Не знаю', 'Не знаю', 'I give up'],
  gaveUp: ['Без ответа', 'Без відповіді', 'No answer given'],
  earlier: ['сначала: {list}', 'спочатку: {list}', 'first: {list}'],
  sendAnswer: ['Ответить', 'Відповісти', 'Answer'],
  yourAnswer: ['Твой ответ: {text}', 'Твоя відповідь: {text}', 'Your answer: {text}'],
  miss: ['Мимо', 'Повз', 'Missed'],
  timeUp: ['Время вышло', 'Час вийшов', 'Time is up'],
  inLibrary: ['В библиотеке', 'У бібліотеці', 'Owned by'],
  played1: ['Наиграно', 'Награно', 'Played'],
  out: ['Вылет', 'Виліт', 'Out'],
  minutesOf: ['{n} мин', '{n} хв', '{n} min'],
  awardsOf: ['{n} из {total}', '{n} з {total}', '{n} of {total}'],
  nextClue: ['Следующая ачивка через {n} с', 'Наступна ачивка через {n} с', 'Next achievement in {n} s'],
  hoursOf: ['{n} ч', '{n} год', '{n} h'],
  notOwned: ['нет в библиотеке', 'немає в бібліотеці', 'not in library'],
  openInIgdb: ['Открыть в IGDB', 'Відкрити в IGDB', 'Open in IGDB'],
  openInSteam: ['Открыть в Steam', 'Відкрити в Steam', 'Open in Steam'],
  next: ['Дальше', 'Далі', 'Next'],
  toResults: ['К итогам', 'До підсумків', 'See results'],
  endGame: ['Закончить игру', 'Завершити гру', 'End game'],
  // таблица
  place: ['Место', 'Місце', 'Place'],
  guessed: ['Угадано', 'Вгадано', 'Correct'],
  multiplier: ['Множитель', 'Множник', 'Multiplier'],
  bestStreak: ['Лучшая серия', 'Найкраща серія', 'Best streak'],
  avgTime: ['Среднее время', 'Середній час', 'Average time'],
  byRound: ['По раундам', 'За раундами', 'By round'],
  points: ['Очки', 'Очки', 'Points'],
  record: ['Рекорд', 'Рекорд', 'Record'],
  beaten: ['побит!', 'побито!', 'beaten!'],
  none: ['нет', 'немає', 'none'],
  seconds: ['{n} с', '{n} с', '{n} s'],
  offline: ['не в сети', 'не в мережі', 'offline'],
  answered: ['есть ответ', 'є відповідь', 'answered'],
  thinking: ['думает', 'думає', 'thinking'],
  markRight: ['верно', 'правильно', 'correct'],
  markWrong: ['мимо', 'повз', 'wrong'],
  markNone: ['без ответа', 'без відповіді', 'no answer'],
  roundMark: ['Раунд {n}: {mark}', 'Раунд {n}: {mark}', 'Round {n}: {mark}'],
  up: ['Выше на {n}', 'Вище на {n}', 'Up {n}'],
  down: ['Ниже на {n}', 'Нижче на {n}', 'Down {n}'],
  // итоги
  nobodyScored: ['Никто не угадал', 'Ніхто не вгадав', 'Nobody scored'],
  draw: ['Ничья: {names}', 'Нічия: {names}', 'Draw: {names}'],
  winner: ['Победа: {name}', 'Перемога: {name}', '{name} wins'],
  again: ['Ещё раз', 'Ще раз', 'Play again'],
  changeMode: ['Сменить режим', 'Змінити режим', 'Change mode'],
  waitHost: ['Ждём ведущего', 'Чекаємо на ведучого', 'Waiting for the host'],
  played: ['Игры этой партии', 'Ігри цієї партії', 'Games in this match'],
  nPoints: ['{n} очко|{n} очка|{n} очков', '{n} очко|{n} очки|{n} очок', '{n} point|{n} points'],
  newRecord: ['Новый рекорд! Прошлый: {n}', 'Новий рекорд! Минулий: {n}', 'New record! The last one was {n}'],
  firstRecord: ['Первый рекорд', 'Перший рекорд', 'First record'],
  sameRecord: ['Повторение рекорда', 'Повторення рекорду', 'Record matched'],
  toRecord: ['До рекорда: {n}', 'До рекорду: {n}', '{n} short of the record'],
};

function detect() {
  try {
    const saved = localStorage.getItem('lang');
    if (LANGS[saved]) return saved;
  } catch { /* приватный режим или тесты */ }
  for (const tag of globalThis.navigator?.languages ?? []) {
    const code = tag.slice(0, 2).toLowerCase();
    if (LANGS[code]) return code;
  }
  return 'en';
}

let lang = detect();
export const getLang = () => lang;
export function setLang(next) {
  lang = next;
  try { localStorage.setItem('lang', next); } catch { /* приватный режим */ }
}

/** Текст по ключу. {n} и другие метки заменяются значениями, по n выбирается форма числа. */
export function t(key, values = {}) {
  let text = TEXT[key][ORDER.indexOf(lang)];
  if (text.includes('|')) {
    const forms = text.split('|');
    const rule = new Intl.PluralRules(lang).select(values.n);
    text = forms[rule === 'one' ? 0 : rule === 'few' ? 1 : forms.length - 1];
  }
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}

export const number = (value, digits = 0) => value.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });

export const texts = TEXT; // для тестов
