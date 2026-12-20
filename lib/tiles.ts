export type PatientLanguage = 'en' | 'ms' | 'zh' | 'ta'

export type LocalizedText = Record<PatientLanguage, string>

export type PatientTile = {
  id: string
  image: string
  urgent: boolean
  label: LocalizedText
  sentence: LocalizedText
}

export const languages: PatientLanguage[] = ['en', 'ms', 'zh', 'ta']

export const languageNames: Record<PatientLanguage, string> = {
  en: 'EN',
  ms: 'MS',
  zh: 'ZH',
  ta: 'TA',
}

export const patientTilePages: PatientTile[][] = [
  [
    {
      id: 'water', image: '/tiles/water.png', urgent: false,
      label: { en: 'Water', ms: 'Air', zh: '水', ta: 'தண்ணீர்' },
      sentence: { en: 'I am thirsty. I need water.', ms: 'Saya dahaga. Saya perlukan air.', zh: '我口渴，我需要喝水。', ta: 'எனக்கு தாகமாக இருக்கிறது. தண்ணீர் வேண்டும்.' },
    },
    {
      id: 'food', image: '/tiles/food.png', urgent: false,
      label: { en: 'Food', ms: 'Makanan', zh: '食物', ta: 'உணவு' },
      sentence: { en: 'I am hungry.', ms: 'Saya lapar.', zh: '我饿了。', ta: 'எனக்கு பசிக்கிறது.' },
    },
    {
      id: 'pain', image: '/tiles/pain.png', urgent: true,
      label: { en: 'Pain', ms: 'Sakit', zh: '疼痛', ta: 'வலி' },
      sentence: { en: 'I am in pain.', ms: 'Saya sakit.', zh: '我很痛。', ta: 'எனக்கு வலிக்கிறது.' },
    },
    {
      id: 'help', image: '/tiles/help.png', urgent: true,
      label: { en: 'Help', ms: 'Bantuan', zh: '帮助', ta: 'உதவி' },
      sentence: { en: 'Please help me. Call the nurse.', ms: 'Tolong saya. Panggil jururawat.', zh: '请帮帮我，叫护士来。', ta: 'தயவுசெய்து உதவுங்கள். செவிலியரை அழையுங்கள்.' },
    },
  ],
  [
    {
      id: 'toilet', image: '/tiles/toilet.png', urgent: false,
      label: { en: 'Toilet', ms: 'Tandas', zh: '厕所', ta: 'கழிவறை' },
      sentence: { en: 'I need the toilet.', ms: 'Saya perlu ke tandas.', zh: '我要上厕所。', ta: 'எனக்கு கழிவறை செல்ல வேண்டும்.' },
    },
    {
      id: 'rest', image: '/tiles/rest.png', urgent: false,
      label: { en: 'Rest', ms: 'Rehat', zh: '休息', ta: 'ஓய்வு' },
      sentence: { en: 'I want to rest.', ms: 'Saya mahu berehat.', zh: '我想休息。', ta: 'நான் ஓய்வெடுக்க விரும்புகிறேன்.' },
    },
    {
      id: 'comfortable', image: '/tiles/comfortable.png', urgent: false,
      label: { en: 'Comfortable', ms: 'Selesa', zh: '舒服', ta: 'வசதி' },
      sentence: { en: 'I am comfortable. I am okay.', ms: 'Saya selesa. Saya okey.', zh: '我很舒服，我没事。', ta: 'நான் வசதியாக இருக்கிறேன். நான் நலமாக இருக்கிறேன்.' },
    },
    {
      id: 'reposition', image: '/tiles/reposition.png', urgent: false,
      label: { en: 'Move me', ms: 'Ubah posisi', zh: '翻身', ta: 'நிலை மாற்று' },
      sentence: { en: 'Please change my position.', ms: 'Tolong ubah kedudukan saya.', zh: '请帮我换个姿势。', ta: 'தயவுசெய்து என் நிலையை மாற்றுங்கள்.' },
    },
  ],
]
