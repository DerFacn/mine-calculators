// A small hand-written demo pack so the calculator works before anything is
// imported. Recipes follow Create 0.5.1 / 6.x and vanilla 1.20+ as closely as
// we know them; import your own game and mod jars for exact data.

const mc = (p) => `minecraft:${p}`;
const cr = (p) => `create:${p}`;
const io = (list) => list.map(([id, count = 1, chance]) => ({ id, count, ...(chance != null ? { chance } : {}) }));
const R = (id, type, inputs, outputs, extra = {}) => ({ id: 'demo:' + id, type, inputs: io(inputs), outputs: io(outputs), ...extra });

const SHAPED = mc('crafting_shaped');
const SHAPELESS = mc('crafting_shapeless');
const SMELT = mc('smelting');

const recipes = [
  // wood
  R('oak_planks', SHAPELESS, [[mc('oak_log')]], [[mc('oak_planks'), 4]]),
  R('spruce_planks', SHAPELESS, [[mc('spruce_log')]], [[mc('spruce_planks'), 4]]),
  R('stick', SHAPED, [['#minecraft:planks', 2]], [[mc('stick'), 4]]),
  R('chest', SHAPED, [['#minecraft:planks', 8]], [[mc('chest')]]),
  R('torch', SHAPED, [[mc('coal')], [mc('stick')]], [[mc('torch'), 4]]),
  R('cut_stripped_oak_log', cr('cutting'), [[mc('oak_log')]], [[mc('stripped_oak_log')]]),
  R('cut_stripped_spruce_log', cr('cutting'), [[mc('spruce_log')]], [[mc('stripped_spruce_log')]]),

  // metals
  R('iron_ingot', SMELT, [[mc('raw_iron')]], [[mc('iron_ingot')]]),
  R('iron_ingot_from_nuggets', SHAPED, [[mc('iron_nugget'), 9]], [[mc('iron_ingot')]]),
  R('iron_ingot_from_block', SHAPELESS, [[mc('iron_block')]], [[mc('iron_ingot'), 9]]),
  R('iron_nugget', SHAPELESS, [[mc('iron_ingot')]], [[mc('iron_nugget'), 9]]),
  R('iron_block', SHAPED, [[mc('iron_ingot'), 9]], [[mc('iron_block')]]),
  R('copper_ingot', SMELT, [[mc('raw_copper')]], [[mc('copper_ingot')]]),
  R('copper_ingot_from_block', SHAPELESS, [[mc('copper_block')]], [[mc('copper_ingot'), 9]]),
  R('copper_block', SHAPED, [[mc('copper_ingot'), 9]], [[mc('copper_block')]]),
  R('gold_ingot', SMELT, [[mc('raw_gold')]], [[mc('gold_ingot')]]),
  R('gold_nugget', SHAPELESS, [[mc('gold_ingot')]], [[mc('gold_nugget'), 9]]),
  R('zinc_ingot', SMELT, [[cr('raw_zinc')]], [[cr('zinc_ingot')]]),
  R('zinc_nugget', SHAPELESS, [[cr('zinc_ingot')]], [[cr('zinc_nugget'), 9]]),
  R('brass_ingot', cr('mixing'), [[mc('copper_ingot')], [cr('zinc_ingot')]], [[cr('brass_ingot'), 2]], { heat: 'heated' }),
  R('iron_sheet', cr('pressing'), [[mc('iron_ingot')]], [[cr('iron_sheet')]]),
  R('copper_sheet', cr('pressing'), [[mc('copper_ingot')]], [[cr('copper_sheet')]]),
  R('golden_sheet', cr('pressing'), [[mc('gold_ingot')]], [[cr('golden_sheet')]]),
  R('brass_sheet', cr('pressing'), [[cr('brass_ingot')]], [[cr('brass_sheet')]]),

  // stone
  R('stone', SMELT, [[mc('cobblestone')]], [[mc('stone')]]),
  R('andesite', SHAPELESS, [[mc('diorite')], [mc('cobblestone')]], [[mc('andesite'), 2]]),
  R('andesite_from_flint', cr('compacting'), [[mc('flint')], [mc('gravel')], ['fluid:minecraft:lava', 100]], [[mc('andesite')]]),
  R('diorite', SHAPED, [[mc('cobblestone'), 2], [mc('quartz'), 2]], [[mc('diorite'), 2]]),
  R('gravel_milling', cr('milling'), [[mc('cobblestone')]], [[mc('gravel')]]),
  R('sand_milling', cr('milling'), [[mc('gravel')]], [[mc('sand')]]),
  R('flint_milling', cr('milling'), [[mc('gravel')]], [[mc('flint')]]),
  R('glass', SMELT, [[mc('sand')]], [[mc('glass')]]),
  R('dried_kelp', SMELT, [[mc('kelp')]], [[mc('dried_kelp')]]),

  // Create components
  R('andesite_alloy', SHAPED, [[mc('andesite'), 2], [mc('iron_nugget'), 2]], [[cr('andesite_alloy')]]),
  R('andesite_alloy_mixing', cr('mixing'), [[mc('andesite')], [mc('iron_nugget')]], [[cr('andesite_alloy')]]),
  R('shaft', SHAPED, [[cr('andesite_alloy'), 2]], [[cr('shaft'), 8]]),
  R('cogwheel', SHAPELESS, [[cr('shaft')], ['#minecraft:planks']], [[cr('cogwheel')]]),
  R('large_cogwheel', SHAPELESS, [[cr('shaft')], ['#minecraft:planks', 2]], [[cr('large_cogwheel')]]),
  R('large_cogwheel_from_little', SHAPELESS, [[cr('cogwheel')], ['#minecraft:planks']], [[cr('large_cogwheel')]]),
  R('andesite_casing', cr('item_application'), [['#minecraft:stripped_logs'], [cr('andesite_alloy')]], [[cr('andesite_casing')]]),
  R('copper_casing', cr('item_application'), [['#minecraft:stripped_logs'], [mc('copper_ingot')]], [[cr('copper_casing')]]),
  R('brass_casing', cr('item_application'), [['#minecraft:stripped_logs'], [cr('brass_ingot')]], [[cr('brass_casing')]]),
  R('gearbox', SHAPELESS, [[cr('andesite_casing')], [cr('cogwheel')]], [[cr('gearbox')]]),
  R('mechanical_press', SHAPED, [[cr('shaft')], [cr('andesite_casing')], [mc('iron_block')]], [[cr('mechanical_press')]]),
  R('rose_quartz', SHAPELESS, [[mc('quartz')], [mc('redstone'), 8]], [[cr('rose_quartz')]]),
  R('polished_rose_quartz', cr('sandpaper_polishing'), [[cr('rose_quartz')]], [[cr('polished_rose_quartz')]]),
  R('electron_tube', SHAPELESS, [[cr('polished_rose_quartz')], [cr('iron_sheet')]], [[cr('electron_tube')]]),
  {
    id: 'demo:precision_mechanism',
    type: cr('sequenced_assembly'),
    loops: 5,
    inputs: io([[cr('golden_sheet')], [cr('cogwheel'), 5], [cr('large_cogwheel'), 5], [mc('iron_nugget'), 5]]),
    outputs: [
      { id: cr('precision_mechanism'), count: 1, chance: 120 / 149 },
      { id: cr('golden_sheet'), count: 1, chance: 8 / 149, byproduct: true },
      { id: cr('andesite_alloy'), count: 1, chance: 8 / 149, byproduct: true },
      { id: cr('cogwheel'), count: 1, chance: 5 / 149, byproduct: true },
    ],
  },
];

const names = {
  en: {
    'create:andesite_alloy': 'Andesite Alloy', 'create:shaft': 'Shaft', 'create:cogwheel': 'Cogwheel',
    'create:large_cogwheel': 'Large Cogwheel', 'create:andesite_casing': 'Andesite Casing', 'create:copper_casing': 'Copper Casing',
    'create:brass_casing': 'Brass Casing', 'create:gearbox': 'Gearbox', 'create:mechanical_press': 'Mechanical Press',
    'create:brass_ingot': 'Brass Ingot', 'create:zinc_ingot': 'Zinc Ingot', 'create:zinc_nugget': 'Zinc Nugget', 'create:raw_zinc': 'Raw Zinc',
    'create:iron_sheet': 'Iron Sheet', 'create:copper_sheet': 'Copper Sheet', 'create:golden_sheet': 'Golden Sheet', 'create:brass_sheet': 'Brass Sheet',
    'create:rose_quartz': 'Rose Quartz', 'create:polished_rose_quartz': 'Polished Rose Quartz', 'create:electron_tube': 'Electron Tube',
    'create:precision_mechanism': 'Precision Mechanism', 'create:belt_connector': 'Mechanical Belt',
    'minecraft:oak_log': 'Oak Log', 'minecraft:spruce_log': 'Spruce Log', 'minecraft:oak_planks': 'Oak Planks', 'minecraft:spruce_planks': 'Spruce Planks',
    'minecraft:stripped_oak_log': 'Stripped Oak Log', 'minecraft:stripped_spruce_log': 'Stripped Spruce Log',
    'minecraft:stick': 'Stick', 'minecraft:chest': 'Chest', 'minecraft:torch': 'Torch', 'minecraft:coal': 'Coal',
    'minecraft:raw_iron': 'Raw Iron', 'minecraft:iron_ingot': 'Iron Ingot', 'minecraft:iron_nugget': 'Iron Nugget', 'minecraft:iron_block': 'Block of Iron',
    'minecraft:raw_copper': 'Raw Copper', 'minecraft:copper_ingot': 'Copper Ingot', 'minecraft:copper_block': 'Block of Copper',
    'minecraft:raw_gold': 'Raw Gold', 'minecraft:gold_ingot': 'Gold Ingot', 'minecraft:gold_nugget': 'Gold Nugget',
    'minecraft:cobblestone': 'Cobblestone', 'minecraft:stone': 'Stone', 'minecraft:andesite': 'Andesite', 'minecraft:diorite': 'Diorite',
    'minecraft:quartz': 'Nether Quartz', 'minecraft:gravel': 'Gravel', 'minecraft:sand': 'Sand', 'minecraft:flint': 'Flint',
    'minecraft:glass': 'Glass', 'minecraft:kelp': 'Kelp', 'minecraft:dried_kelp': 'Dried Kelp', 'minecraft:redstone': 'Redstone Dust',
    'fluid:minecraft:lava': 'Lava', 'fluid:minecraft:water': 'Water',
    '#minecraft:planks': 'Any Planks', '#minecraft:stripped_logs': 'Any Stripped Log',
  },
  uk: {
    'create:andesite_alloy': 'Андезитовий сплав', 'create:shaft': 'Вал', 'create:cogwheel': 'Шестерня',
    'create:large_cogwheel': 'Велика шестерня', 'create:andesite_casing': 'Андезитовий корпус', 'create:copper_casing': 'Мідний корпус',
    'create:brass_casing': 'Латунний корпус', 'create:gearbox': 'Коробка передач', 'create:mechanical_press': 'Механічний прес',
    'create:brass_ingot': 'Латунний злиток', 'create:zinc_ingot': 'Цинковий злиток', 'create:zinc_nugget': 'Цинковий самородок', 'create:raw_zinc': 'Сирий цинк',
    'create:iron_sheet': 'Залізна пластина', 'create:copper_sheet': 'Мідна пластина', 'create:golden_sheet': 'Золота пластина', 'create:brass_sheet': 'Латунна пластина',
    'create:rose_quartz': 'Рожевий кварц', 'create:polished_rose_quartz': 'Полірований рожевий кварц', 'create:electron_tube': 'Електронна лампа',
    'create:precision_mechanism': 'Точний механізм', 'create:belt_connector': 'Механічна стрічка',
    'minecraft:oak_log': 'Дубова колода', 'minecraft:spruce_log': 'Ялинова колода', 'minecraft:oak_planks': 'Дубові дошки', 'minecraft:spruce_planks': 'Ялинові дошки',
    'minecraft:stripped_oak_log': 'Обтесана дубова колода', 'minecraft:stripped_spruce_log': 'Обтесана ялинова колода',
    'minecraft:stick': 'Палиця', 'minecraft:chest': 'Скриня', 'minecraft:torch': 'Смолоскип', 'minecraft:coal': 'Вугілля',
    'minecraft:raw_iron': 'Необроблене залізо', 'minecraft:iron_ingot': 'Залізний злиток', 'minecraft:iron_nugget': 'Залізний самородок', 'minecraft:iron_block': 'Залізний блок',
    'minecraft:raw_copper': 'Необроблена мідь', 'minecraft:copper_ingot': 'Мідний злиток', 'minecraft:copper_block': 'Мідний блок',
    'minecraft:raw_gold': 'Необроблене золото', 'minecraft:gold_ingot': 'Золотий злиток', 'minecraft:gold_nugget': 'Золотий самородок',
    'minecraft:cobblestone': 'Кругляк', 'minecraft:stone': 'Камінь', 'minecraft:andesite': 'Андезит', 'minecraft:diorite': 'Діорит',
    'minecraft:quartz': 'Незерський кварц', 'minecraft:gravel': 'Гравій', 'minecraft:sand': 'Пісок', 'minecraft:flint': 'Кремінь',
    'minecraft:glass': 'Скло', 'minecraft:kelp': 'Ламінарія', 'minecraft:dried_kelp': 'Сушена ламінарія', 'minecraft:redstone': 'Редстоуновий пил',
    'fluid:minecraft:lava': 'Лава', 'fluid:minecraft:water': 'Вода',
    '#minecraft:planks': 'Будь-які дошки', '#minecraft:stripped_logs': 'Будь-яка обтесана колода',
  },
};

export const STARTER_PACK = {
  id: 'builtin-demo',
  builtin: true,
  name: 'Demo: vanilla + Create basics',
  createdAt: 0,
  recipes,
  tags: {
    'minecraft:planks': ['minecraft:oak_planks', 'minecraft:spruce_planks'],
    'minecraft:stripped_logs': ['minecraft:stripped_oak_log', 'minecraft:stripped_spruce_log'],
  },
  names,
  icons: {},
  stats: { recipes: recipes.length, tags: 2, names: Object.keys(names.en).length, icons: 0 },
};
