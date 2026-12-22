// Spanish names for each block-list group, so a Spanish label is checked as carefully as an English one.
// Same shape as K in rules.js: t = definitely present (red), m = maybe (Extra care note), x = look-alikes
// that must not match. Written without accents: matching ignores accents (azúcar = azucar).
//
// "manteca" alone can be lard (Spain) or butter (Argentina), so it's a maybe for both; "manteca de cacao"
// is cocoa butter and never matches.

export const ES = {
  milk: {
    t: ['leche', 'leche en polvo', 'leche entera', 'leche desnatada', 'leche descremada', 'leche semidesnatada', 'leche condensada',
      'solidos lacteos', 'solidos de leche', 'lacteo', 'lacteos', 'suero de leche', 'suero lacteo', 'lactosuero', 'suero en polvo',
      'caseina', 'caseinato', 'caseinatos', 'caseinato de sodio', 'caseinato sodico', 'lactosa', 'mantequilla', 'grasa lactea',
      'grasa de leche', 'proteina de leche', 'proteinas de leche', 'proteinas lacteas', 'nata', 'crema de leche', 'queso', 'quesos',
      'yogur', 'yogurt', 'yogures', 'cuajada', 'requeson', 'kefir', 'dulce de leche', 'manjar', 'ghee'],
    m: ['manteca'],
    x: ['leche de coco', 'leche de almendra', 'leche de almendras', 'leche de soja', 'leche de soya', 'leche de avena', 'leche de arroz',
      'manteca de cacao', 'manteca de karite', 'mantequilla de cacahuete', 'mantequilla de mani', 'crema de cacahuete', 'crema de mani',
      'crema de coco', 'sin leche', 'sin lacteos', 'crema de cacao'] },
  egg: {
    t: ['huevo', 'huevos', 'huevo entero', 'huevo en polvo', 'clara de huevo', 'claras de huevo', 'yema de huevo', 'yemas de huevo', 'yema',
      'yemas', 'ovoalbumina', 'albumina', 'albumina de huevo', 'lisozima', 'mayonesa', 'merengue'],
    x: ['sin huevo'] },
  peanut: { t: ['cacahuete', 'cacahuetes', 'cacahuate', 'cacahuates', 'mani', 'aceite de cacahuete', 'aceite de mani'] },
  treenut: {
    t: ['almendra', 'almendras', 'anacardo', 'anacardos', 'nuez', 'nueces', 'nuez de nogal', 'pecana', 'pecanas', 'pacana', 'pacanas',
      'pistacho', 'pistachos', 'avellana', 'avellanas', 'macadamia', 'nuez de brasil', 'nueces de brasil', 'castana de caju', 'merey',
      'pinon', 'pinones', 'praline', 'mazapan', 'frutos de cascara', 'fruto de cascara', 'frutos secos'],
    x: ['nuez moscada', 'nuez de coco', 'coco', 'sin frutos secos'] },
  wheat: {
    t: ['trigo', 'harina de trigo', 'semola', 'semola de trigo', 'trigo duro', 'espelta', 'cuscus', 'bulgur', 'kamut', 'escanda', 'triticale'],
    x: ['trigo sarraceno', 'alforfon', 'sin trigo'] },
  gluten: {
    t: ['gluten', 'trigo', 'cebada', 'centeno', 'espelta', 'malta', 'extracto de malta', 'semola', 'cuscus', 'kamut', 'escanda', 'triticale'],
    m: ['avena', 'copos de avena'], x: ['sin gluten', 'trigo sarraceno', 'alforfon'] },
  soy: {
    t: ['soja', 'soya', 'haba de soja', 'habas de soja', 'proteina de soja', 'proteina de soya', 'salsa de soja', 'salsa de soya', 'tofu',
      'miso', 'tamari'],
    m: ['lecitina', 'lecitinas'], x: ['lecitina de girasol', 'sin soja'] },
  fish: {
    t: ['pescado', 'pescados', 'aceite de pescado', 'gelatina de pescado', 'salsa de pescado', 'anchoa', 'anchoas', 'boqueron', 'boquerones',
      'bacalao', 'salmon', 'atun', 'sardina', 'sardinas', 'caballa', 'merluza', 'abadejo', 'bonito', 'surimi', 'pez'],
    m: ['salsa inglesa', 'salsa worcestershire'] },
  shellfish: {
    t: ['marisco', 'mariscos', 'crustaceo', 'crustaceos', 'molusco', 'moluscos', 'gamba', 'gambas', 'camaron', 'camarones', 'langostino',
      'langostinos', 'cangrejo', 'langosta', 'cigala', 'cigalas', 'krill', 'vieira', 'vieiras', 'ostra', 'ostras', 'ostion', 'ostiones',
      'salsa de ostras', 'mejillon', 'mejillones', 'almeja', 'almejas', 'calamar', 'calamares', 'pulpo', 'sepia', 'caracol', 'caracoles'],
    x: ['seta de ostra', 'setas de ostra', 'girgola'] },
  sesame: { t: ['sesamo', 'ajonjoli', 'semillas de sesamo', 'aceite de sesamo', 'tahini', 'tahin'] },
  mustard: { t: ['mostaza', 'semillas de mostaza', 'harina de mostaza'] },
  celery: { t: ['apio', 'apionabo', 'sal de apio'] },
  lupin: { t: ['altramuz', 'altramuces', 'lupino', 'harina de altramuz'] },
  sulphite: { t: ['sulfito', 'sulfitos', 'dioxido de azufre', 'anhidrido sulfuroso', 'metabisulfito', 'bisulfito'] },
  gelatin: {
    t: ['gelatina', 'gelatina de cerdo', 'gelatina porcina', 'gelatina bovina', 'gelatina animal', 'colageno', 'colageno hidrolizado'],
    x: ['gelatina vegetal', 'gelatina vegana'] },
  pork: {
    t: ['cerdo', 'porcino', 'porcina', 'manteca de cerdo', 'grasa de cerdo', 'tocino', 'beicon', 'jamon', 'panceta', 'chorizo', 'salchichon',
      'chicharron', 'sobrasada', 'morcilla', 'lomo embuchado', 'gelatina de cerdo', 'cochinillo'],
    m: ['gelatina', 'manteca', 'mono y digliceridos de acidos grasos', 'mono y digliceridos', 'monogliceridos',
      'digliceridos', 'salchicha', 'salchichas', 'acido estearico'],
    x: ['manteca de cacao', 'manteca vegetal', 'manteca de karite'] },
  beef: {
    t: ['vacuno', 'carne de vacuno', 'ternera', 'carne de res', 'res', 'buey', 'sebo', 'sebo de vacuno', 'grasa de vacuno', 'grasa de res',
      'caldo de res', 'caldo de carne de vacuno', 'extracto de carne de vacuno', 'bovino', 'bovina', 'gelatina bovina', 'rabo de toro'],
    m: ['gelatina', 'mono y digliceridos', 'acido estearico'] },
  meat: {
    t: ['carne', 'carnes', 'pollo', 'grasa de pollo', 'caldo de pollo', 'extracto de pollo', 'gallina', 'pavo', 'pato', 'ganso', 'cordero',
      'cabra', 'conejo', 'venado', 'extracto de carne', 'caldo de carne', 'ternera', 'vacuno', 'cerdo', 'jamon', 'tocino', 'chorizo'],
    m: ['caldo', 'aroma natural', 'aromas naturales', 'mono y digliceridos', 'acido estearico', 'vitamina d3', 'glicerol', 'glicerina'],
    x: ['caldo de verduras', 'caldo vegetal', 'sin carne', 'carne de membrillo', 'carne de coco'] },
  rennet: {
    t: ['cuajo', 'cuajo animal', 'pepsina', 'lipasa'], m: ['queso', 'enzimas', 'enzimas lacticas'],
    x: ['cuajo microbiano', 'cuajo vegetal'] },
  carmine: { t: ['carmin', 'cochinilla', 'acido carminico'] },
  shellac: { t: ['goma laca'], m: ['agente de recubrimiento', 'glaseante'] },
  cysteine: { t: ['cisteina', 'l-cisteina'] },
  bonechar: { t: ['fosfato de hueso', 'carbon de hueso', 'harina de hueso'] },
  honey: { t: ['miel', 'jalea real', 'propoleo', 'propoleos', 'cera de abeja', 'polen'], x: ['miel de cana', 'miel de palma', 'miel de agave'] },
  alcohol: {
    t: ['alcohol', 'etanol', 'alcohol etilico', 'vino', 'cerveza', 'ron', 'brandy', 'conac', 'licor', 'jerez', 'sidra', 'vino de cocina', 'ginebra',
      'aguardiente', 'tequila', 'pisco'],
    m: ['extracto de vainilla', 'aroma', 'aromas', 'aroma natural', 'aromas naturales', 'saborizante', 'saborizantes'],
    x: ['sin alcohol', 'vinagre de vino', 'vinagre de sidra', 'polialcoholes', 'alcohol cetilico'] },
  onion: {
    t: ['cebolla', 'cebollas', 'cebolla en polvo', 'cebolla deshidratada', 'cebolla frita', 'chalota', 'chalotas', 'puerro', 'puerros',
      'cebollino', 'cebolleta', 'cebolla verde', 'cebollin', 'cebolla morada'],
    m: ['especias', 'especia', 'condimento', 'condimentos', 'aroma natural', 'aromas naturales', 'aromas', 'hortalizas deshidratadas',
      'verduras deshidratadas', 'sazonador'] },
  garlic: {
    t: ['ajo', 'ajos', 'ajo en polvo', 'ajo deshidratado', 'sal de ajo', 'extracto de ajo', 'aceite de ajo', 'pasta de ajo', 'ajo negro'],
    m: ['especias', 'especia', 'condimento', 'condimentos', 'aroma natural', 'aromas naturales', 'aromas', 'hortalizas deshidratadas',
      'verduras deshidratadas', 'sazonador'] },
  asafoetida: { t: ['asafetida', 'asa fetida'], m: ['especias', 'especia', 'mezcla de especias', 'condimento', 'condimentos', 'masala'] },
  roots: {
    t: ['patata', 'patatas', 'papa', 'papas', 'fecula de patata', 'almidon de patata', 'zanahoria', 'zanahorias', 'remolacha', 'rabano',
      'nabo', 'boniato', 'batata', 'camote', 'yuca', 'mandioca', 'tapioca', 'jengibre', 'curcuma fresca', 'cebolla', 'ajo'],
    x: ['azucar de remolacha'] },
  mushroom: {
    t: ['champinon', 'champinones', 'seta', 'setas', 'hongo', 'hongos', 'boletus', 'trufa', 'trufas', 'shiitake', 'micoproteina'],
    m: ['extracto de levadura'] },
};

// Spanish "may contain" wording: what follows is a trace warning, not an ingredient.
export const ES_TRACE = 'puede contener|contiene trazas|trazas de|puede tener trazas|elaborado en (una )?(planta|fabrica|instalacion)|fabricado en (una )?(planta|fabrica|instalacion)|procesado en (una )?(planta|fabrica)';
