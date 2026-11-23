const fs = require('fs');
const path = require('path');
const data = require('@emoji-mart/data');

const inv = JSON.parse(fs.readFileSync('scripts/tgs_inventory.json', 'utf8'));
const chpicMap = JSON.parse(fs.readFileSync('scripts/chpic_map.json', 'utf8'));

const emojiByNative = new Map();
const emojiById = new Map();
const emojiCategoryMap = new Map();

for (const cat of data.categories) {
  for (const id of cat.emojis) {
    emojiCategoryMap.set(id, cat.id);
  }
}

for (const id in data.emojis) {
  const em = data.emojis[id];
  emojiById.set(id, em);
  if (em.skins && em.skins.length > 0) {
    for (const skin of em.skins) {
      if (!emojiByNative.has(skin.native)) {
        emojiByNative.set(skin.native, { ...em, id, category: emojiCategoryMap.get(id) || 'symbols' });
      }
    }
  }
}

const manualOverrides = {
  '008': { char: '😂', name: 'Face with Tears of Joy', category: 'people', id: 'joy' },
  '017': { char: '😌', name: 'Relieved Face', category: 'people', id: 'relieved' },
  '025': { char: '😛', name: 'Face with Tongue', category: 'people', id: 'stuck_out_tongue' },
  '032': { char: '😎', name: 'Smiling Face with Sunglasses', category: 'people', id: 'sunglasses' },
  '036': { char: '🙂‍↕️', name: 'Head Shaking Vertically', category: 'people', id: 'head_nod' },
  '039': { char: '🙂‍↔️', name: 'Head Shaking Horizontally', category: 'people', id: 'head_shake' },
  '043': { char: '😕', name: 'Confused Face', category: 'people', id: 'confused' },
  '063': { char: '🤤', name: 'Drooling Face', category: 'people', id: 'drooling_face' },
  '076': { char: '🥳', name: 'Partying Face', category: 'people', id: 'partying_face' },
  '079': { char: '😐', name: 'Neutral Face', category: 'people', id: 'neutral_face' },
  '084': { char: '😯', name: 'Hushed Face', category: 'people', id: 'hushed' },
  '112': { char: '👻', name: 'Ghost', category: 'people', id: 'ghost' },
  '119': { char: '😺', name: 'Grinning Cat Face', category: 'nature', id: 'smiley_cat' },
  '129': { char: '🤲', name: 'Palms Up Together', category: 'people', id: 'palms_up_together' },
  '135': { char: '👎', name: 'Thumbs Down', category: 'people', id: '-1' },
  '140': { char: '🫷', name: 'Leftwards Pushing Hand', category: 'people', id: 'leftwards_pushing_hand' },
  '144': { char: '🫰', name: 'Hand with Index Finger and Thumb Crossed', category: 'people', id: 'hand_with_index_finger_and_thumb_crossed' },
  '146': { char: '🤘', name: 'Sign of the Horns', category: 'people', id: 'the_horns' },
  '152': { char: '👈', name: 'Backhand Index Pointing Left', category: 'people', id: 'point_left' },
  '169': { char: '🙏', name: 'Folded Hands', category: 'people', id: 'pray' },
  '173': { char: '🦿', name: 'Mechanical Leg', category: 'people', id: 'mechanical_leg' },
  '197': { char: '👨‍🏫', name: 'Teacher', category: 'people', id: 'male_teacher' },
  '199': { char: '👨‍💻', name: 'Technologist', category: 'people', id: 'male_technologist' },
  '222': { char: '🎩', name: 'Top Hat', category: 'objects', id: 'tophat' },
  '229': { char: '💼', name: 'Briefcase', category: 'objects', id: 'briefcase' },
  '232': { char: '🐱', name: 'Cat Face', category: 'nature', id: 'cat' },
  '242': { char: '🦁', name: 'Lion', category: 'nature', id: 'lion_face' },
  '264': { char: '🦄', name: 'Unicorn', category: 'nature', id: 'unicorn' },
  '271': { char: '🐜', name: 'Ant', category: 'nature', id: 'ant' },
  '279': { char: '🦂', name: 'Scorpion', category: 'nature', id: 'scorpion' },
  '287': { char: '🦞', name: 'Lobster', category: 'nature', id: 'lobster' },
  '295': { char: '🦈', name: 'Shark', category: 'nature', id: 'shark' },
  '317': { char: '🦙', name: 'Llama', category: 'nature', id: 'llama' },
  '336': { char: '🦦', name: 'Otter', category: 'nature', id: 'otter' },
  '353': { char: '🍃', name: 'Leaf Fluttering in Wind', category: 'nature', id: 'leaves' },
  '356': { char: '🍀', name: 'Four Leaf Clover', category: 'nature', id: 'four_leaf_clover' },
  '364': { char: '🥀', name: 'Wilted Flower', category: 'nature', id: 'wilted_flower' },
  '391': { char: '🌩', name: 'Cloud with Lightning', category: 'nature', id: 'cloud_with_lightning' },
  '410': { char: '🍉', name: 'Watermelon', category: 'foods', id: 'watermelon' },
  '433': { char: '🍱', name: 'Bento Box', category: 'foods', id: 'bento' },
  '436': { char: '🍥', name: 'Fish Cake with Swirl', category: 'foods', id: 'fish_cake' },
  '441': { char: '🧁', name: 'Cupcake', category: 'foods', id: 'cupcake' },
  '443': { char: '🎂', name: 'Birthday Cake', category: 'foods', id: 'birthday' },
  '456': { char: '🧃', name: 'Beverage Box', category: 'foods', id: 'beverage_box' },
  '475': { char: '🏸', name: 'Badminton', category: 'activity', id: 'badminton' },
  '483': { char: '🏅', name: 'Sports Medal', category: 'activity', id: 'medal_sports' },
  '485': { char: '🎟', name: 'Admission Tickets', category: 'activity', id: 'admission_tickets' },
  '487': { char: '🎭', name: 'Performing Arts', category: 'activity', id: 'performing_arts' },
  '497': { char: '🎬', name: 'Clapper Board', category: 'activity', id: 'clapper' },
  '498': { char: '🎤', name: 'Microphone', category: 'activity', id: 'microphone' },
  '515': { char: '🚓', name: 'Police Car', category: 'places', id: 'police_car' },
  '516': { char: '🚑', name: 'Ambulance', category: 'places', id: 'ambulance' },
  '531': { char: '🎙', name: 'Studio Microphone', category: 'objects', id: 'studio_microphone' },
  '537': { char: '⌛️', name: 'Hourglass Done', category: 'objects', id: 'hourglass' },
  '541': { char: '🏭', name: 'Factory', category: 'places', id: 'factory' },
  '553': { char: '🎇', name: 'Sparkler', category: 'activity', id: 'sparkler' },
  '560': { char: '📱', name: 'Mobile Phone', category: 'objects', id: 'iphone' },
  '569': { char: '🛢', name: 'Oil Drum', category: 'objects', id: 'oil_drum' },
  '581': { char: '🧨', name: 'Firecracker', category: 'activity', id: 'firecracker' },
  '588': { char: '💈', name: 'Barber Pole', category: 'places', id: 'barber' },
  '589': { char: '🔭', name: 'Telescope', category: 'objects', id: 'telescope' },
  '590': { char: '🔬', name: 'Microscope', category: 'objects', id: 'microscope' },
  '613': { char: '🪄', name: 'Magic Wand', category: 'objects', id: 'magic_wand' },
  '648': { char: '❤️', name: 'Red Heart', category: 'symbols', id: 'heart' },
  '654': { char: '💙', name: 'Blue Heart', category: 'symbols', id: 'blue_heart' },
  '664': { char: '💕', name: 'Two Hearts', category: 'symbols', id: 'two_hearts' },
  '667': { char: '💢', name: 'Anger Symbol', category: 'symbols', id: 'anger' },
  '668': { char: '💖', name: 'Sparkling Heart', category: 'symbols', id: 'sparkling_heart' },
  '669': { char: '↗️', name: 'Up-Right Arrow', category: 'symbols', id: 'arrow_upper_right' },
  '677': { char: '♌️', name: 'Leo', category: 'symbols', id: 'leo' },
  '678': { char: '♍️', name: 'Virgo', category: 'symbols', id: 'virgo' },
  '680': { char: '♏️', name: 'Scorpio', category: 'symbols', id: 'scorpio' },
  '694': { char: '‼️', name: 'Double Exclamation Mark', category: 'symbols', id: 'bangbang' },
  '695': { char: '⁉️', name: 'Exclamation Question Mark', category: 'symbols', id: 'interrobang' },
  '698': { char: '🛂', name: 'Passport Control', category: 'symbols', id: 'passport_control' },
  '708': { char: '🆕', name: 'NEW Button', category: 'symbols', id: 'new' },
  '736': { char: '🏳️‍⚧️', name: 'Transgender Flag', category: 'flags', id: 'transgender_flag', ru: 'Трансгендерный флаг' },
  '737': { char: '🇺🇳', name: 'United Nations', category: 'flags', id: 'flag-un', ru: 'ООН' },
  '738': { char: '🇦🇺', name: 'Australia', category: 'flags', id: 'flag-au', ru: 'Австралия' },
  '741': { char: '🇦🇽', name: 'Aland Islands', category: 'flags', id: 'flag-ax', ru: 'Аландские острова' },
  '742': { char: '🇦🇱', name: 'Albania', category: 'flags', id: 'flag-al', ru: 'Албания' },
  '750': { char: '🇦🇷', name: 'Argentina', category: 'flags', id: 'flag-ar', ru: 'Аргентина' },
  '767': { char: '🇧🇦', name: 'Bosnia & Herzegovina', category: 'flags', id: 'flag-ba', ru: 'Босния и Герцеговина' },
  '769': { char: '🇧🇷', name: 'Brazil', category: 'flags', id: 'flag-br', ru: 'Бразилия' },
  '796': { char: '🇬🇬', name: 'Guernsey', category: 'flags', id: 'flag-gg', ru: 'Гернси' },
  '803': { char: '🇬🇪', name: 'Georgia', category: 'flags', id: 'flag-ge', ru: 'Грузия' },
  '804': { char: '🇬🇺', name: 'Guam', category: 'flags', id: 'flag-gu', ru: 'Гуам' },
  '811': { char: '🇪🇬', name: 'Egypt', category: 'flags', id: 'flag-eg', ru: 'Египет' },
  '814': { char: '🇿🇼', name: 'Zimbabwe', category: 'flags', id: 'flag-zw', ru: 'Зимбабве' },
  '817': { char: '🇮🇩', name: 'Indonesia', category: 'flags', id: 'flag-id', ru: 'Индонезия' },
  '819': { char: '🇮🇶', name: 'Iraq', category: 'flags', id: 'flag-iq', ru: 'Ирак' },
  '820': { char: '🇮🇷', name: 'Iran', category: 'flags', id: 'flag-ir', ru: 'Иран' },
  '821': { char: '🇮🇪', name: 'Ireland', category: 'flags', id: 'flag-ie', ru: 'Ирландия' },
  '832': { char: '🇶🇦', name: 'Qatar', category: 'flags', id: 'flag-qa', ru: 'Катар' },
  '835': { char: '🇰🇬', name: 'Kyrgyzstan', category: 'flags', id: 'flag-kg', ru: 'Кыргызстан' },
  '840': { char: '🇨🇴', name: 'Colombia', category: 'flags', id: 'flag-co', ru: 'Колумбия' },
  '849': { char: '🇨🇼', name: 'Curacao', category: 'flags', id: 'flag-cw', ru: 'Кюрасао' },
  '866': { char: '🇲🇱', name: 'Mali', category: 'flags', id: 'flag-ml', ru: 'Мали' },
  '869': { char: '🇲🇦', name: 'Morocco', category: 'flags', id: 'flag-ma', ru: 'Марокко' },
  '871': { char: '🇲🇭', name: 'Marshall Islands', category: 'flags', id: 'flag-mh', ru: 'Маршалловы острова' },
  '877': { char: '🇲🇳', name: 'Mongolia', category: 'flags', id: 'flag-mn', ru: 'Монголия' },
  '885': { char: '🇳🇱', name: 'Netherlands', category: 'flags', id: 'flag-nl', ru: 'Нидерланды' },
  '900': { char: '🇨🇰', name: 'Cook Islands', category: 'flags', id: 'flag-ck', ru: 'Острова Кука' },
  '916': { char: '🇸🇻', name: 'El Salvador', category: 'flags', id: 'flag-sv', ru: 'Сальвадор' },
  '943': { char: '🇹🇭', name: 'Thailand', category: 'flags', id: 'flag-th', ru: 'Таиланд' },
  '944': { char: '🇹🇼', name: 'Taiwan', category: 'flags', id: 'flag-tw', ru: 'Тайвань' },
  '945': { char: '🇹🇿', name: 'Tanzania', category: 'flags', id: 'flag-tz', ru: 'Танзания' },
  '958': { char: '🇺🇾', name: 'Uruguay', category: 'flags', id: 'flag-uy', ru: 'Уругвай' },
  '959': { char: '🇫🇴', name: 'Faroe Islands', category: 'flags', id: 'flag-fo', ru: 'Фарерские острова' },
  '960': { char: '🇫🇯', name: 'Fiji', category: 'flags', id: 'flag-fj', ru: 'Фиджи' },
  '961': { char: '🇵🇭', name: 'Philippines', category: 'flags', id: 'flag-ph', ru: 'Филиппины' },
  '962': { char: '🇫🇮', name: 'Finland', category: 'flags', id: 'flag-fi', ru: 'Финляндия' },
  '963': { char: '🇫🇰', name: 'Falkland Islands', category: 'flags', id: 'flag-fk', ru: 'Фолклендские острова' },
  '964': { char: '🇫🇷', name: 'France', category: 'flags', id: 'flag-fr', ru: 'Франция' },
  '965': { char: '🇬🇫', name: 'French Guiana', category: 'flags', id: 'flag-gf', ru: 'Французская Гвиана' },
  '966': { char: '🇵🇫', name: 'French Polynesia', category: 'flags', id: 'flag-pf', ru: 'Французская Полинезия' },
  '967': { char: '🇹🇫', name: 'French Southern Territories', category: 'flags', id: 'flag-tf', ru: 'Французские Южные территории' },
  '968': { char: '🇭🇷', name: 'Croatia', category: 'flags', id: 'flag-hr', ru: 'Хорватия' },
  '969': { char: '🇨🇫', name: 'Central African Republic', category: 'flags', id: 'flag-cf', ru: 'ЦАР' },
  '970': { char: '🇹🇩', name: 'Chad', category: 'flags', id: 'flag-td', ru: 'Чад' },
  '971': { char: '🇲🇪', name: 'Montenegro', category: 'flags', id: 'flag-me', ru: 'Черногория' },
  '972': { char: '🇨🇿', name: 'Czechia', category: 'flags', id: 'flag-cz', ru: 'Чехия' },
  '973': { char: '🇨🇱', name: 'Chile', category: 'flags', id: 'flag-cl', ru: 'Чили' },
  '974': { char: '🇨🇭', name: 'Switzerland', category: 'flags', id: 'flag-ch', ru: 'Швейцария' },
  '975': { char: '🇸🇪', name: 'Sweden', category: 'flags', id: 'flag-se', ru: 'Швеция' },
  '976': { char: '🇱🇰', name: 'Sri Lanka', category: 'flags', id: 'flag-lk', ru: 'Шри-Ланка' },
  '977': { char: '🇪🇨', name: 'Ecuador', category: 'flags', id: 'flag-ec', ru: 'Эквадор' },
  '978': { char: '🇬🇶', name: 'Equatorial Guinea', category: 'flags', id: 'flag-gq', ru: 'Экваториальная Гвинея' },
  '979': { char: '🇪🇷', name: 'Eritrea', category: 'flags', id: 'flag-er', ru: 'Эритрея' },
  '980': { char: '🇸🇿', name: 'Eswatini', category: 'flags', id: 'flag-sz', ru: 'Эсватини' },
  '981': { char: '🇪🇪', name: 'Estonia', category: 'flags', id: 'flag-ee', ru: 'Эстония' },
  '982': { char: '🇪🇹', name: 'Ethiopia', category: 'flags', id: 'flag-et', ru: 'Эфиопия' },
  '983': { char: '🇬🇸', name: 'South Georgia', category: 'flags', id: 'flag-gs', ru: 'Южная Георгия' },
  '984': { char: '🇿🇦', name: 'South Africa', category: 'flags', id: 'flag-za', ru: 'ЮАР' },
  '985': { char: '🇸🇸', name: 'South Sudan', category: 'flags', id: 'flag-ss', ru: 'Южный Судан' },
  '986': { char: '🇯🇲', name: 'Jamaica', category: 'flags', id: 'flag-jm', ru: 'Ямайка' },
  '987': { char: '🇯🇵', name: 'Japan', category: 'flags', id: 'flag-jp', ru: 'Япония' },
  '988': { char: '🎌', name: 'Crossed Flags', category: 'flags', id: 'crossed_flags', ru: 'Скрещенные флаги' },
  '989': { char: '🎣', name: 'Fishing Pole', category: 'activity', id: 'fishing_pole_and_fish', ru: 'Рыбалка' },
  '990': { char: '🏑', name: 'Field Hockey', category: 'activity', id: 'field_hockey_stick_and_ball', ru: 'Хоккей на траве' },
  '991': { char: '🏒', name: 'Ice Hockey', category: 'activity', id: 'ice_hockey_stick_and_puck', ru: 'Хоккей с шайбой' },
  '992': { char: '🥍', name: 'Lacrosse', category: 'activity', id: 'lacrosse', ru: 'Лакросс' },
  '993': { char: '🪃', name: 'Boomerang', category: 'activity', id: 'boomerang', ru: 'Бумеранг' },
  '994': { char: '🏏', name: 'Cricket', category: 'activity', id: 'cricket_bat_and_ball', ru: 'Крикет' },
  '995': { char: '🥌', name: 'Curling Stone', category: 'activity', id: 'curling_stone', ru: 'Керлинг' },
  '996': { char: '🥋', name: 'Martial Arts Uniform', category: 'activity', id: 'martial_arts_uniform', ru: 'Кимоно' },
  '997': { char: '🪓', name: 'Axe', category: 'objects', id: 'axe', ru: 'Топор' }
};

const ruKeywordDictionary = {
  smile: ['улыбка', 'веселый', 'смайл', 'радость'],
  happy: ['счастье', 'радостный', 'довольный'],
  grin: ['ухмылка', 'лыбится', 'улыбка'],
  laugh: ['смех', 'ржач', 'смешно', 'угарает', 'хохот'],
  joy: ['радость', 'слезы радости', 'смех'],
  sweat: ['пот', 'волнение', 'облегчение'],
  tears: ['слезы', 'плач', 'плачет'],
  cry: ['плачет', 'слезы', 'грустно', 'рыдает'],
  sob: ['рыдания', 'слезы', 'истерика'],
  sad: ['грусть', 'печаль', 'тоска', 'расстроен'],
  love: ['любовь', 'сердце', 'влюблен', 'обожает'],
  heart: ['сердце', 'сердечко', 'любовь'],
  kiss: ['поцелуй', 'целует', 'чмок'],
  wink: ['подмигивает', 'мигает', 'хитрый'],
  cool: ['круто', 'очки', 'стиль', 'крутой'],
  sunglasses: ['солнцезащитные очки', 'крутой', 'очки'],
  tongue: ['язык', 'дразнит', 'показывает язык'],
  angry: ['злость', 'злой', 'ярость', 'сердитый'],
  rage: ['ярость', 'гнев', 'бешенство'],
  fear: ['страх', 'испуг', 'боится'],
  scream: ['крик', 'шок', 'ужас'],
  shock: ['шок', 'офигел', 'удивление'],
  surprise: ['сюрприз', 'удивление', 'неожиданно'],
  sleep: ['сон', 'спит', 'дремлет', 'устал'],
  tired: ['усталость', 'устал', 'замучился'],
  thinking: ['думает', 'мысли', 'размышляет', 'хм'],
  think: ['думает', 'мысли'],
  shrug: ['пожимает плечами', 'хз', 'не знаю'],
  thumbs: ['палец', 'класс', 'лайк'],
  up: ['вверх', 'лайк', 'одобряет'],
  down: ['вниз', 'дизлайк', 'осуждает'],
  ok: ['ок', 'хорошо', 'нормально'],
  hand: ['рука', 'ладонь', 'жест'],
  clap: ['хлопает', 'аплодисменты', 'браво'],
  pray: ['молитва', 'пожалуйста', 'спасибо', 'просьба'],
  fire: ['огонь', 'пламя', 'пожар', 'жара', 'топ'],
  star: ['звезда', 'сияние', 'блеск'],
  sparkles: ['искры', 'блеск', 'сияние', 'волшебство'],
  skull: ['череп', 'смерть', 'умер', 'смешно до смерти'],
  ghost: ['призрак', 'привидение', 'бу'],
  poop: ['какашка', 'говно', 'дерьмо'],
  alien: ['пришелец', 'инопланетянин', 'нло'],
  robot: ['робот', 'андроид', 'бот'],
  cat: ['кот', 'кошка', 'котик'],
  dog: ['собака', 'пес', 'щенок'],
  monkey: ['обезьяна', 'мартышка'],
  eyes: ['глаза', 'смотрит', 'наблюдает'],
  check: ['галочка', 'готово', 'верно'],
  cross: ['крестик', 'нет', 'ошибка'],
  party: ['вечеринка', 'праздник', 'туса', 'тусовка'],
  birthday: ['день рождения', 'торт', 'праздник'],
  gift: ['подарок', 'сюрприз', 'коробка'],
  money: ['деньги', 'бабки', 'доллар', 'богатство'],
  rocket: ['ракета', 'взлет', 'космос', 'туземун'],
  warning: ['внимание', 'опасность', 'предупреждение'],
  sun: ['солнце', 'тепло', 'лето', 'ясно'],
  moon: ['луна', 'месяц', 'ночь'],
  cloud: ['облако', 'туча', 'пасмурно'],
  rain: ['дождь', 'ливень', 'капли'],
  snow: ['снег', 'зима', 'снегопад'],
  coffee: ['кофе', 'чашка', 'бодрость', 'утро'],
  tea: ['чай', 'кружка', 'чаепитие'],
  beer: ['пиво', 'бокал', 'бар', 'тусовка'],
  wine: ['вино', 'бокал', 'вечер'],
  pizza: ['пицца', 'еда', 'фастфуд'],
  burger: ['бургер', 'гамбургер', 'еда'],
  car: ['машина', 'автомобиль', 'авто'],
  plane: ['самолет', 'полет', 'рейс', 'путешествие'],
  flag: ['флаг', 'страна', 'государство']
};

function generateRussianKeywords(name, enKeywords, cat, ruName) {
  const set = new Set();
  if (ruName) {
    ruName.toLowerCase().split(/[\s,.-]+/).filter(Boolean).forEach(w => set.add(w));
  }
  if (cat === 'flags') {
    set.add('флаг');
    set.add('страна');
  }

  const allEn = [name.toLowerCase(), ...enKeywords.map(k => k.toLowerCase())].join(' ');
  for (const key in ruKeywordDictionary) {
    if (allEn.includes(key)) {
      ruKeywordDictionary[key].forEach(w => set.add(w));
    }
  }

  return Array.from(set);
}

const catalog = [];
const seenIds = new Map();

for (let i = 0; i < inv.length; i++) {
  const item = inv[i];
  const file = item.f;
  const num = file.replace('.tgs', '');
  const override = manualOverrides[num];

  let char = '';
  let id = '';
  let name = '';
  let category = '';
  let enKeywords = [];
  let ruName = '';

  if (override) {
    char = override.char;
    id = override.id;
    name = override.name;
    category = override.category;
    ruName = override.ru || '';
    const mart = emojiById.get(id) || emojiByNative.get(char);
    if (mart) {
      enKeywords = mart.keywords || [];
      if (!name) name = mart.name;
    }
  } else {
    char = chpicMap[num];
    if (char) {
      const mart = emojiByNative.get(char);
      if (mart) {
        id = mart.id;
        name = mart.name;
        category = mart.category;
        enKeywords = mart.keywords || [];
      } else {
        id = `emoji_${num}`;
        name = item.nm || `Emoji ${num}`;
        category = 'symbols';
      }
    } else {
      id = `emoji_${num}`;
      name = item.nm || `Emoji ${num}`;
      char = '✨';
      category = 'symbols';
    }
  }

  if (item.nm && /[а-яА-Я]/.test(item.nm)) {
    const cleanRu = item.nm.replace(/^[0-9]+\s*/, '').replace(/\.mp4$/, '').trim();
    if (cleanRu && !ruName) ruName = cleanRu;
  }

  const ruKeywords = generateRussianKeywords(name, enKeywords, category, ruName);
  const allKeywords = Array.from(new Set([...enKeywords, ...ruKeywords, name.toLowerCase()]));

  let finalId = id;
  if (seenIds.has(id)) {
    const count = seenIds.get(id) + 1;
    seenIds.set(id, count);
    finalId = `${id}_${count}`;
  } else {
    seenIds.set(id, 1);
  }

  catalog.push({
    id: finalId,
    file,
    path: `./stickers/RestrictedEmoji_tgs/${file}`,
    name,
    char,
    category,
    keywords: allKeywords
  });
}

console.log('Catalog built:', catalog.length, 'items');
console.log('Sample item 0:', catalog[0]);
console.log('Sample item 7:', catalog[7]);
console.log('Sample item 737:', catalog[737]);
console.log('Sample item 996:', catalog[996]);

fs.writeFileSync('src/lib/animated-emojis-catalog.json', JSON.stringify(catalog, null, 2), 'utf8');
console.log('Written to src/lib/animated-emojis-catalog.json');
