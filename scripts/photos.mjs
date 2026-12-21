import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { profiles } from './photo-profiles.mjs'
import { renderPhoto } from './photo-render.mjs'

// Only manually reviewed images enter the local seed. File order and names may change.
const root = fileURLToPath(new URL('../', import.meta.url))
const input = path.resolve(process.argv[2] ?? path.join(root, '..', 'Image from Instagram'))
const output = path.join(root, 'photos')
const report = path.join(output, 'report')
const sourceHashes = [
  'bad3b9a48531613fecf90d94d66b277254be57ea511569be8fd2385b883d09f8',
  'c70c086964ffc0ad970a9f64cef90dd9de878e5551afb255546e9d3d9165247a',
  '4dbe53c90630d1196778f44b56bc14e21d12dece87015c89c80bb5b8a62c4991',
  '252580277c1da6f01b8901b2f88e13da9df024c41b017cf5b0047db785fe9df3',
  '4a96362a1f23b8c4fb0214b55ffc4ac023f75c9d33fa6838840e3915a584cdde',
  'a7173ec91172d7134b92d7ab06d73ab7831c0e9e9c9247c3302f40783c0f8992',
  '9c100b6a7d976b66628c45f92f470fa0e075918b426b46b9c2d6d74e5b5fc958',
  '0bbc42a298fcb8c33dbcd4425a8237fbbeb434297005a485fefc7f35f0642997',
  'dd72ce421d59a3ec8c5a9c1dcf182969db29154a9d5c7633841a00f0a2e681de',
  'b4923833abe0e4d214ff65ca795c170cd9ed2ea22fdd67e3822978f7a19296c6',
  'b6d6881d610b914974cbca14ff509e45c2bb72dd6f55c7aecf618194cbf2f4bc',
  '7be35a381992af6f06a98f3787bf0fc848c0650e0f54fb3c3e60ca3db299255d',
  '174e89cc4069b2df80f87eaa8de7468840ca28b7e4c7287f6ad94c59a7287409',
  'bd9f7448c0d08f57ab3c0316ac76582ad59f9507fb08bdcea35aebc376bdc915',
  '7896e9b8e538ccffb87a93d2211f9466237c30035ba4db596e67aebcf0422e61',
  'c79b2cf36755b59e1df58e62432da7b4f9361b828a274043b0ebf20cd4c3fb2f',
  '4705761051ec3ee90d90b35a3fa967733bc105e12b28e4088ef5c861f2ed3325',
  '2318feebc5af0228e65347a40b1531088d355c56ac0fd5479d66c20291c19b5b',
  '6194808a8eb67c300a851eca967f9de4f2755684bcc68c6a872f3414b79a517a',
  '31ab0fe9a8c188d1689d0da5b4f2759388279556ff1289bd523d2dfca204ff7b',
]
const categories = [
  ['interer', 'В интерьере'],
  ['relef', 'Рельеф'],
  ['perelivy', 'Переливы'],
  ['grafika', 'Графика'],
].map(([slug, title], i) => ({
  id: '336fc8a0-a8a0-479b-a18a-' + String(i + 1).padStart(12, '0'),
  title,
  slug,
  sort_order: i + 1,
  is_active: true,
}))

// Contact sheet indices identify the views. The first photo is the cover.
const selection = [
  {
    slug: 'svetlyy-relef',
    title: 'Светлый рельеф',
    category: 'interer',
    photos: [2],
    description:
      'Под бра стена кажется тёплой, а чуть ниже отливает серебром. На границе света и тени проступают тонкие неровные линии.',
  },
  {
    slug: 'teplyy-pesok',
    title: 'Тёплый песок',
    category: 'relef',
    photos: [10],
    description:
      'Слева свет скользит по мелкому зерну. К правому краю бежевый цвет становится глубже и заметнее рваные края широких мазков.',
  },
  {
    slug: 'serebristaya-dymka',
    title: 'Серебристая дымка',
    category: 'perelivy',
    photos: [5],
    description:
      'Ребро стены разделяет два оттенка. С одной стороны мазки почти сливаются в серебристую дымку, с другой виден каждый штрих.',
  },
  {
    slug: 'myagkaya-bronza',
    title: 'Мягкая бронза',
    category: 'interer',
    photos: [6],
    description:
      'На стене под узорным карнизом чередуются шероховатые и гладкие участки. Боковой свет придаёт им розовато-бронзовый блеск.',
  },
  {
    slug: 'toplenoe-moloko',
    title: 'Топлёное молоко',
    category: 'interer',
    photos: [3, 4],
    description:
      'Светлая отделка перекликается с тёплым тоном деревянного потолка. Издали стены выглядят почти однотонными, вблизи видны короткие изогнутые штрихи.',
  },
  {
    slug: 'grafitovye-volny',
    title: 'Графитовые волны',
    category: 'grafika',
    photos: [11],
    description:
      'Широкие дуги накладываются друг на друга. Свет цепляется за их края, а в углублениях остаются тонкие тёмные полосы.',
  },
  {
    slug: 'melkoe-zerno',
    title: 'Мелкое зерно',
    category: 'relef',
    photos: [8, 9],
    description:
      'На серо-бежевой поверхности видны горизонтальные бороздки и короткие поперечные штрихи. Тени по краям подчёркивают зернистый рисунок.',
  },
  {
    slug: 'rozovyy-otliv',
    title: 'Розовый отлив',
    category: 'perelivy',
    photos: [20],
    description:
      'Над розово-лиловым фоном видна россыпь светлых точек. В верхней части кадра рельеф даёт мягкий персиковый блик.',
  },
  {
    slug: 'tonkie-shtrihi',
    title: 'Тонкие штрихи',
    category: 'relef',
    photos: [13],
    description:
      'На светлом серо-зелёном фоне пересекаются тонкие бороздки. Справа рельеф отбрасывает резкие короткие тени.',
  },
  {
    slug: 'tush',
    title: 'Тушь',
    category: 'grafika',
    photos: [15],
    description:
      'Тёмные пятна переходят в крапинки и тонкие росчерки. Между ними остаются широкие участки светлого фона.',
  },
  {
    slug: 'slonovaya-kost',
    title: 'Слоновая кость',
    category: 'perelivy',
    photos: [1],
    description:
      'Молочные и бежевые мазки ложатся в разных направлениях. Рисунок лучше всего виден в светлой части стены.',
  },
  {
    slug: 'serye-zavitki',
    title: 'Серые завитки',
    category: 'grafika',
    photos: [19],
    description:
      'Повторяющиеся дуги складываются в крупные завитки. На тёплом светлом фоне видны и тонкие серые линии, и россыпь тёмных точек.',
  },
  {
    slug: 'skolzyashchiy-svet',
    title: 'Скользящий свет',
    category: 'perelivy',
    photos: [14],
    description:
      'От тёмного левого края к правому нарастает свет. Мелкие выступы дают узкие белые блики на сероватом фоне.',
  },
  {
    slug: 'beloe-na-belom',
    title: 'Белое на белом',
    category: 'relef',
    photos: [18],
    description:
      'По молочно-белой поверхности разбросаны светло-серые островки. Их очертания читаются благодаря разнице между гладкими и зернистыми участками.',
  },
]
const hold = [
  {
    n: 7,
    slug: 'yarkiy-akcent',
    title: 'Яркий акцент',
    category: 'interer',
    reason:
      'Основную часть кадра занимают двери. Из-за мягкого фокуса фактура стены различима слабо. Желателен более близкий снимок.',
  },
  {
    n: 12,
    slug: 'zolotistye-dugi',
    title: 'Золотистые дуги',
    category: 'grafika',
    reason: 'Широкая тень сверху и следы сжатия на мелких деталях. Нужен кадр при более равномерном свете.',
  },
  {
    n: 16,
    slug: 'serye-roscherki',
    title: 'Серые росчерки',
    category: 'grafika',
    reason:
      'Завитки напоминают № 19, но совпадение объекта не установлено. Уточнить связь и проверить тёмную горизонтальную линию сверху.',
  },
  {
    n: 17,
    slug: 'dymchatyy-seryy',
    title: 'Дымчатый серый',
    category: 'perelivy',
    reason: 'Мягкий фокус и яркий отблеск справа мешают различить детали. Проверить по оригиналу с камеры.',
  },
]

// Caption, accessible alt text and visual notes for the owner.
const notes = {
  1: [
    'Широкие мазки видны в верхнем правом углу.',
    'Светлая стена с мягкими бежевыми и молочными переливами, снятая под углом',
    'Мягкие мазки, тёплый молочный тон, сдержанный рисунок. Вертикальный крупный план под углом.',
  ],
  2: [
    'Тёплый свет бра и серебристый блик над розами.',
    'Светлая рельефная стена с тёмным бра вверху и букетом бело-розовых роз внизу',
    'Тонкие островки рельефа, бежевый и серебристый, классическое бра. Вертикальный фронтальный кадр.',
  ],
  3: [
    'Кремовые стены между деревом потолка и тёмной нижней полосой.',
    'Угол с двумя кремовыми фактурными стенами под деревянным потолком с круглыми светильниками',
    'Неглубокие штрихи, светлый персиково-бежевый цвет, простая геометрия. Общий план через проём.',
  ],
  4: [
    'Мелкие углубления и короткие дуги на тёплом фоне.',
    'Крупный план кремовой стены с короткими тонкими дугами и неглубокими неровностями',
    'Редкий рельеф, персиковый оттенок, спокойный рисунок. Фронтальный крупный план.',
  ],
  5: [
    'Резкая граница между светлой и тёмной сторонами угла.',
    'Вертикальное ребро стены между серебристой и серо-бежевой поверхностями с мягкими мазками',
    'Широкие тональные мазки, светло-серый и серо-коричневый, геометричная композиция. Ракурс на внешнее ребро.',
  ],
  6: [
    'Бронзовый отблеск под светлым резным карнизом.',
    'Розовато-бежевая стена с грубыми рельефными краями, светлым карнизом и выключателем справа',
    'Выраженный рельеф и гладкие участки, оттенок бронзы, классический декор. Вертикальный вид вдоль стены.',
  ],
  7: [
    'Ярко-розовая стена между светлыми дверями.',
    'Насыщенно-розовая стена с белым выключателем и розеткой между двумя светлыми дверями',
    'Слабо заметные переходы тона, фуксия и белый, яркий контраст. Фронтальный общий план.',
  ],
  8: [
    'Горизонтальные бороздки на зернистом сером фоне.',
    'Крупный план тёплой серой стены с мелким зерном и горизонтальными рельефными штрихами',
    'Шероховатое зерно, серо-бежевый тон, прямые линии. Фронтальный крупный план, свет сверху.',
  ],
  9: [
    'Поперечные штрихи пересекают более длинные линии.',
    'Глубокие поперечные штрихи и мелкие бороздки на серо-бежевой шероховатой стене',
    'Грубоватая зернистость, нейтральная серая гамма, пересекающиеся штрихи. Крупный план под небольшим углом.',
  ],
  10: [
    'Неровные песочные мазки в боковом свете.',
    'Бежевая поверхность с песчаным зерном и широкими рельефными мазками, освещённая слева',
    'Зернистая поверхность, оттенки тёплого песка, природный рисунок. Квадратный крупный план.',
  ],
  11: [
    'Светлые гребни на тёмных дугах.',
    'Широкие графитовые дуги с серебристыми рёбрами и тонкими бороздками на стене',
    'Волнистый рельеф, графитовые и холодные серые оттенки, контрастная графика. Горизонтальная деталь.',
  ],
  12: [
    'Золотистые мазки под широкой полосой тени.',
    'Изогнутые линии на золотисто-бежевой поверхности, верхняя часть кадра в тени',
    'Расходящиеся мазки, тёплая охра, блестящие участки. Крупная деталь с резкой границей света и тени.',
  ],
  13: [
    'На правой стороне стены видны тонкие тени от выступов.',
    'Бледная серо-зелёная стена с пересекающимися штрихами и выраженным рельефом справа',
    'Резкий рельеф, серый с зелёным отливом, асимметричный узор. Вертикальный крупный план.',
  ],
  14: [
    'Серебристый блик усиливается к правому краю.',
    'Светло-серая стена с мелкими выступами и ярким боковым бликом справа',
    'Тонкие границы рельефа, серо-жемчужный тон, плавный переход света. Косой крупный план.',
  ],
  15: [
    'Густые тёмные пятна на белёсом фоне.',
    'Чёрные и тёмно-серые прерывистые росчерки на светлой неоднородной поверхности',
    'Контрастные росчерки, чёрный и белый, абстрактный рисунок. Фронтальный крупный план.',
  ],
  16: [
    'Тёмные дуги и мелкие светлые точки.',
    'Серые разрозненные дуги и мелкие блики на светлом пятнистом фоне',
    'Крапчатые завитки, светло-серый фон, крупная графика. Фронтальный фрагмент.',
  ],
  17: [
    'Серые разводы в рассеянном свете.',
    'Мягкие серые мазки с тёмными вкраплениями и светлым пятном вверху справа',
    'Расплывчатый рисунок, дымчатые оттенки серого, мягкие переходы. Крупный план.',
  ],
  18: [
    'Светло-серые островки с рваными краями.',
    'Молочная стена с редкими сероватыми рельефными участками разной формы',
    'Низкий рельеф, молочная гамма, едва заметный контраст. Вид под небольшим углом.',
  ],
  19: [
    'Серые завитки на бежевой основе.',
    'Крупные дугообразные серые линии на светло-бежевом крапчатом фоне',
    'Тонкие линии с мелким крапом, серо-бежевый цвет, повторяющиеся дуги. Квадратный крупный план.',
  ],
  20: [
    'От розово-лилового в тени до персикового на свету.',
    'Розово-лиловая рельефная стена с персиковым бликом в верхнем правом углу',
    'Мелкие выступы и гладкие участки, розовая гамма, цветовой акцент. Вид прямо на стену.',
  ],
}

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n')
const bySlug = (slug) => categories.find((c) => c.slug === slug)
const inspect = (file) => sharp(file, { failOn: 'warning', limitInputPixels: 40_000_000 })
const imageId = (n) => '7d903c3f-d2cc-4971-9255-' + sourceHashes[n - 1].slice(0, 12)
const projectId = (n) => '604b958b-bc0b-4627-80e9-' + sourceHashes[n - 1].slice(0, 12)

async function scan(dir) {
  const files = []
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name)
    if (item.isDirectory()) files.push(...(await scan(file)))
    else if (item.isFile() && /\.(jpe?g|png|webp)$/iu.test(item.name)) files.push(file)
  }
  return files.sort((a, b) => a.localeCompare(b, 'en'))
}

// Fully decode the file read back from disk, including the last scanline.
async function saveChecked(rel, bytes, width, height) {
  const file = path.join(output, rel)
  await writeFile(file, bytes)
  const persisted = await readFile(file)
  const metadata = await inspect(persisted).metadata()
  if (metadata.format !== 'webp' || !persisted.equals(bytes)) throw Error('Ошибка записи ' + rel)
  const { info } = await inspect(persisted).raw().toBuffer({ resolveWithObject: true })
  if (info.width !== width || info.height !== height) throw Error('Ошибка размеров ' + rel)
}

const inputToOutput = path.relative(input, output)
if (!inputToOutput || (!inputToOutput.startsWith('..') && !path.isAbsolute(inputToOutput))) {
  throw Error('Выберите отдельную исходную папку, не включающую photos.')
}
const files = await scan(input)
const manifest = []
const seen = new Map()
const catalog = new Map()
for (const file of files) {
  const bytes = await readFile(file)
  const sha256 = hash(bytes)
  const n = sourceHashes.indexOf(sha256) + 1
  const row = {
    original: path.relative(input, file).split(path.sep).join('/'),
    sha256,
    source_bytes: bytes.length,
    processed: null,
    thumbnail: null,
    category: null,
    title: null,
    description: null,
    alt: null,
    status: 'review',
    rights_confirmed: false,
  }
  manifest.push(row)
  if (seen.has(sha256)) {
    row.status = 'duplicate'
    if (n) row.same_as_index = n
    row.duplicate_of = seen.get(sha256)
    row.reason = 'Полностью совпадает с файлом ' + row.duplicate_of
    continue
  }
  seen.set(sha256, row.original)
  try {
    const meta = await inspect(bytes).metadata()
    if (!['jpeg', 'webp', 'png'].includes(meta.format) || (meta.pages ?? 1) > 1) {
      throw Error('Не поддерживается')
    }
    Object.assign(row, { source_format: meta.format, source_width: meta.width, source_height: meta.height })
    if (!n) {
      await inspect(bytes).stats()
      row.reason = 'Новый файл. Требуется просмотр и описание.'
      continue
    }
    catalog.set(n, { row, bytes })
  } catch {
    row.status = 'invalid'
    row.reason = 'Не удалось прочитать файл как одиночное изображение JPEG, PNG или WebP.'
  }
}
const missing = sourceHashes.map((_, i) => i + 1).filter((n) => !catalog.has(n))
if (missing.length) {
  throw Error(
    'Не найдены исходники из утверждённого набора № ' + missing.join(', ') + '. Карточки не изменены.',
  )
}
for (const dir of ['processed', 'thumbnails', 'review', 'report', 'report/aligned']) {
  await mkdir(path.join(output, dir), { recursive: true })
}
await mkdir(path.join(root, 'data'), { recursive: true })
for (const [n, { row, bytes }] of catalog) {
  const project = selection.find((p) => p.photos.includes(n))
  const card = project || hold.find((p) => p.n === n)
  const side = project && project.photos[0] !== n
  const slug = card.slug + (side ? '-detail' : '')
  const [caption, alt, visual] = notes[n]
  const edit = profiles[n]
  const { width, height, encode, reference } = await renderPhoto(bytes, edit)
  const full = await encode(width, 94)
  const thumb = await encode(640, 90)
  const processed = (project ? 'processed/' : 'review/') + slug + '.webp'
  const thumbnail = (project ? 'thumbnails/' : 'review/') + slug + '-sm.webp'
  await saveChecked(processed, full, width, height)
  await saveChecked(thumbnail, thumb, 640, Math.round((height * 640) / width))
  const variants = []
  for (const size of [320, 864, 1152]) {
    if (size > width * 0.91) continue
    const name = (project ? 'thumbnails/' : 'review/') + slug + '-' + size + '.webp'
    const resized = await encode(size, size === 320 ? 87 : 91)
    const scaledHeight = Math.round((height * size) / width)
    await saveChecked(name, resized, size, scaledHeight)
    variants.push({
      path: name,
      width: size,
      height: scaledHeight,
      bytes: resized.length,
      sha256: hash(resized),
    })
  }
  const aligned = edit.edges || edit.crop ? 'report/aligned/' + slug + '.webp' : null
  if (aligned) await saveChecked(aligned, await reference(), width, height)
  const source = path
    .relative(report, path.join(input, row.original))
    .split(path.sep)
    .map(encodeURIComponent)
    .join('/')
  Object.assign(row, {
    source,
    aligned,
    variants,
    n,
    title: card.title,
    photo_title: side ? card.title + ' вблизи' : card.title,
    category: bySlug(card.category).title,
    description: card.description ?? caption,
    caption,
    alt,
    visual,
    status: project ? 'selected' : 'review',
    project_slug: project?.slug ?? null,
    cover: Boolean(project && !side),
    reason: card.reason ?? null,
    adjustments: edit,
    processed,
    thumbnail,
    width,
    height,
    output_bytes: full.length,
    thumbnail_bytes: thumb.length,
    output_sha256: hash(full),
    thumbnail_sha256: hash(thumb),
  })
}
for (const row of manifest) {
  if (hash(await readFile(path.join(input, row.original))) !== row.sha256) {
    throw Error('Исходник изменился во время проверки ' + row.original)
  }
}
const projects = selection.map(({ slug, title, description, category, photos }, i) => ({
  id: projectId(photos[0]),
  title,
  slug,
  description,
  category_id: bySlug(category).id,
  status: 'published',
  is_featured: i < 6,
  sort_order: i + 1,
  seo_title: '',
  seo_description: '',
  cover_image_id: imageId(photos[0]),
  images: photos.map((n, j) => {
    const { processed, thumbnail, alt, caption, width, height } = catalog.get(n).row
    return {
      id: imageId(n),
      url: '/media/' + path.basename(processed),
      thumb: '/media/' + path.basename(thumbnail),
      alt,
      caption,
      sort_order: j + 1,
      width,
      height,
    }
  }),
}))

await json(path.join(root, 'data', 'categories.json'), categories)
await json(path.join(root, 'data', 'projects.json'), projects)
await json(path.join(report, 'manifest.json'), manifest)

// Local review files are intentionally outside both public/ and the web media paths.
const sorted = [...catalog].sort(([a], [b]) => a - b).map(([, item]) => item.row)
const selected = sorted.filter((r) => r.status === 'selected')
const excluded = manifest.filter((r) => r.status !== 'selected')
const duplicates = manifest.filter((r) => r.status === 'duplicate')
const unexpected = excluded.filter((r) => !r.n && r.status !== 'duplicate')
const cards = projects.map((p) => {
  const images = p.images.map((im) => selected.find((row) => imageId(row.n) === im.id))
  return { project: p, images }
})
const home = 'Как свет меняет оттенок и глубину рельефа.'
const intro =
  'На общих планах видно, как отделка сочетается с деревом и светильниками. Откройте крупный план, чтобы рассмотреть отдельные мазки, зерно и тени на стене.'
const totals = [
  'Исходных файлов — ' + files.length,
  'Уникальных кадров с копиями WebP и миниатюрами — ' + sorted.length,
  'Выбрано для локального просмотра — ' + selected.length,
  'Карточек в портфолио — ' + projects.length,
  'Избранных карточек — ' + projects.filter((p) => p.is_featured).length,
  'Требуют проверки — ' + (excluded.length - duplicates.length),
  'Точных дублей — ' + duplicates.length,
]
const rights =
  'Перед публикацией каждого снимка владелец должен подтвердить авторство работы и право на использование фотографии. Здесь показан локальный отбор. Фотографии никуда не отправлены.'
const format =
  'Из 20 уникальных кадров 18 оказались файлами WebP с расширением JPG, ещё два — JPEG. Формат проверен по содержимому. Нумерация соответствует первоначальному контактному листу.'
const edits =
  'Каждый из 20 снимков имеет индивидуальную тоновую кривую, цветовой баланс и коррекцию рельефа. На № 3, 5 и 7 выровнены вертикали. У № 1, 9 и 18 обрезаны посторонние края. Новые детали не дорисованы. Все размеры рассчитаны из исходных пикселей. Полные WebP сохранены с качеством 94, уменьшенные — 87–91.'
const grouped =
  'Кадры № 3 и 4 дают общий и крупный планы кремового рельефа, № 8 и 9 показывают одинаковую зернистую отделку. Они собраны попарно по характеру фактуры и цвету. Совпадение конкретного объекта стоит уточнить у владельца. Другие похожие по тону кадры не приписаны одной комнате.'
const checked =
  'Все подготовленные WebP и миниатюры полностью декодированы после записи. Проверены формат, размеры и совпадение данных на диске. Контрольные суммы исходников до и после обработки совпали.'
const label = (r) => '№ ' + r.n + ' ' + r.photo_title
const changes = (r) => r.adjustments.note

const summary = [
  '# Отбор фотографий для портфолио',
  '',
  ...totals.map((t) => '- ' + t),
  '',
  rights,
  '',
  'Исходники — ' + input,
  '',
  'Результаты — ' + output,
  '',
  '[До и после](./compare.html) · [Открыть визуальный каталог](./index.html) · [Манифест](./manifest.json) · [Все исходники](./contact.jpg)',
  '',
  '## Карточки для локального просмотра',
  '',
  grouped,
  '',
  ...cards.flatMap(({ project, images }) => [
    '### ' + project.title + (project.is_featured ? ' — избранное' : ''),
    '',
    project.description,
    '',
    ...images.map(
      (r) => '- [' + label(r) + '](../' + r.processed + ') — ' + r.visual + ' Обработка — ' + changes(r),
    ),
    '',
  ]),
  '## Вне портфолио',
  '',
  ...sorted
    .filter((r) => r.status === 'review')
    .map((r) => '- [' + label(r) + '](../' + r.processed + ') — ' + changes(r) + ' ' + r.reason),
  ...duplicates.map((r) => '- ' + r.original + ' — ' + r.reason + '. Повторная копия не создавалась.'),
  ...unexpected.map((r) => '- ' + r.original + ' — ' + r.reason),
  '',
  '## Тексты для сайта',
  '',
  'Для главной страницы',
  '',
  home,
  '',
  'Для раздела «Наши работы»',
  '',
  intro,
  '',
  '## Обработка и проверка',
  '',
  format,
  '',
  edits,
  '',
  checked,
  '',
  'В manifest.json пути указаны относительно каталога photos. Параметр crop задаёт число обрезанных пикселей слева, сверху, справа и снизу. Значения white указывают сдвиг красного, зелёного и синего каналов в средних тонах.',
  '',
  'Команда npm run photos заново собирает копии и исходный каталог data/projects.json. Изменения в базе сайта эта команда не затрагивает.',
]
await writeFile(path.join(report, 'report.md'), summary.join('\n') + '\n')

const sheet = []
for (const row of sorted) {
  const i = row.n - 1
  const left = (i % 5) * 328
  const top = Math.floor(i / 5) * 356
  const preview = await inspect(catalog.get(row.n).bytes)
    .resize({ width: 312, height: 314, fit: 'contain', background: '#f5f2ec' })
    .png()
    .toBuffer()
  const caption = Buffer.from(
    '<svg width="320" height="32"><text x="12" y="23" font-size="16" fill="#252522" font-family="Arial">' +
      row.n +
      '    /    ' +
      row.source_width +
      ' × ' +
      row.source_height +
      '    /    ' +
      row.source_format.toUpperCase() +
      '</text></svg>',
  )
  sheet.push({ input: preview, left: left + 8, top: top + 8 }, { input: caption, left, top: top + 322 })
}
const originalDuplicate = duplicates.find((r) => r.same_as_index === 19)
if (originalDuplicate) {
  sheet.push(
    { ...sheet[36], left: 8, top: 1432 },
    {
      left: 0,
      top: 1746,
      input: Buffer.from(
        '<svg width="320" height="32"><text x="12" y="23" font-size="16" fill="#252522" font-family="Arial">21    /    = 19</text></svg>',
      ),
    },
  )
}
await sharp({
  create: { width: 1640, height: originalDuplicate ? 1780 : 1424, channels: 3, background: '#f5f2ec' },
})
  .composite(sheet)
  .jpeg({ quality: 90 })
  .toFile(path.join(report, 'contact.jpg'))

// Offline catalogue. No analytics, scripts, external fonts or network dependencies.
const escapeHtml = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const view = (r) =>
  [
    '<figure><a href="../' +
      r.processed +
      '"><img loading="lazy" src="../' +
      r.thumbnail +
      '" alt="' +
      escapeHtml(r.alt) +
      '" width="' +
      r.width +
      '" height="' +
      r.height +
      '"></a>',
    '<figcaption><small>№ ' +
      String(r.n).padStart(2, '0') +
      ' &nbsp; / &nbsp; ' +
      r.width +
      ' × ' +
      r.height +
      ' &nbsp; / &nbsp; ' +
      Math.round(r.output_bytes / 1024) +
      ' КБ</small><p>' +
      escapeHtml(r.caption) +
      '</p>',
    '<details><summary>О фотографии</summary><p>' +
      escapeHtml(r.visual) +
      '</p><p>' +
      escapeHtml(changes(r)) +
      '</p><small>' +
      escapeHtml(r.original) +
      '</small></details></figcaption></figure>',
  ].join('')
const entries = cards.map(({ project, images }) =>
  [
    '<article><div><small>' +
      (project.is_featured ? 'Избранное &nbsp; / &nbsp; ' : '') +
      images[0].category +
      '</small>',
    '<h3>' + escapeHtml(project.title) + '</h3><p>' + escapeHtml(project.description) + '</p></div>',
    '<div class="frames">' + images.map(view).join('') + '</div></article>',
  ].join(''),
)
const page = [
  '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta name="robots" content="noindex,nofollow"><title>Фотографии стен · Локальный отбор</title>',
  `<style>
    *{box-sizing:border-box}html{background:#f5f2ec;color:#252522;font:16px/1.55 Arial,sans-serif}
    body{margin:0 auto;padding:4vw;max-width:1280px}
    h1,h2,h3{font:normal clamp(2.4rem,6vw,5.8rem)/1 Georgia,serif;letter-spacing:-.04em;margin:.4em 0}
    h2{font-size:clamp(2rem,4vw,3.8rem);margin-top:2em}
    h3{font-size:clamp(1.7rem,3vw,2.4rem)}
    header{padding:3vw 0 1vw}p{max-width:72ch;margin:.4em 0 1em;text-wrap:pretty}
    nav, .stats{display:flex;flex-wrap:wrap;gap:12px 24px}nav{margin:24px 0}
    a,summary{color:#4a563a;text-underline-offset:.2em;cursor:pointer}
    a:focus-visible,summary:focus-visible{outline:2px solid currentColor;outline-offset:3px}
    .stats{padding:24px 0;margin-top:3vw;border-top:1px solid #c8c0b4}
    .stats div{flex:1 1 124px}strong{display:block;font:normal 48px/1.3 Georgia,serif}
    small,.stats div{font-size:14px;color:#625b51;overflow-wrap:anywhere}
    article{display:grid;grid-template-columns:30% 1fr;gap:6%;border-top:1px solid #c8c0b4;padding:40px 0}
    .frames{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:16px}
    figure{margin:0}img{display:block;max-height:490px;width:100%;height:auto;object-fit:contain;object-position:left top}
    figcaption{padding:12px 0;max-width:58ch}details p{font-size:15px}
    @media(max-width:680px){article{grid-template-columns:1fr;gap:8px}article{padding:22px 0}.stats div{flex-basis:40%}}
    @media print{body{padding:0}nav,details{display:none}article{break-inside:avoid;padding:16px 0}img{max-height:220px}}
  </style>`,
  '<main><header><small>Локальный каталог &nbsp; / &nbsp; Декоративная отделка стен</small><h1>Фотографии стен</h1>',
  '<p>' +
    rights +
    '</p><nav><a href="compare.html">До и после</a><a href="#selection">Портфолио</a><a href="#review">На проверку</a><a href="contact.jpg">Лист исходников</a>',
  '<a href="manifest.json">Манифест JSON</a><a href="report.md">Текстовый отчёт</a></nav>',
  '<div class="stats">' +
    [
      [files.length, 'исходных файлов'],
      [selected.length, 'снимков в отборе'],
      [cards.length, 'карточек'],
      [excluded.length - duplicates.length, 'на проверку'],
      [duplicates.length, 'повторных файлов'],
    ]
      .map(([count, name]) => '<div><strong>' + count + '</strong>' + name + '</div>')
      .join('') +
    '</div></header>',
  '<h2 id="selection">Портфолио</h2><p>Чтобы увидеть снимок в полном размере, нажмите на него.</p>',
  ...entries,
  '<h2 id="review">На проверку</h2><p>Эти снимки сохранены отдельно. Они не входят в портфолио.</p>',
  ...sorted
    .filter((r) => r.status === 'review')
    .map(
      (r) =>
        '<article><div><h3>' +
        escapeHtml(r.title) +
        '</h3><p>' +
        escapeHtml(r.reason) +
        '</p></div>' +
        view(r) +
        '</article>',
    ),
  ...unexpected.map((r) => '<p>' + escapeHtml(r.original) + ' — ' + escapeHtml(r.reason) + '</p>'),
  '<h2>Проверка файлов</h2><p>' +
    format +
    '</p><p>' +
    edits +
    '</p><p>' +
    grouped +
    '</p><p>' +
    checked +
    '</p>',
  ...duplicates.map(
    (r) => '<p><small>' + escapeHtml(r.original) + ' — ' + escapeHtml(r.reason) + '</small></p>',
  ),
  '</main></html>',
]
await writeFile(path.join(report, 'index.html'), page.join('\n'))
const comparison = sorted.map(
  ({ n, photo_title, status, source, aligned, processed, thumbnail, width, height, adjustments }) => ({
    n,
    title: photo_title,
    status,
    source,
    aligned,
    processed,
    thumbnail,
    width,
    height,
    note: adjustments.note,
  }),
)
const template = await readFile(new URL('./photo-compare.html', import.meta.url), 'utf8')
await writeFile(
  path.join(report, 'compare.html'),
  template.replace('<!--photos-->', () => JSON.stringify(comparison).replaceAll('<', '\\u003c')),
)
console.log(totals.join('\n') + '\n' + path.join(report, 'index.html'))
