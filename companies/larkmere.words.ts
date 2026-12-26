import type { Words } from '@operations/assistant';

/**
 * How people name the things of this trade. Only the assistant of the demo needs it, because it understands with rules.
 * A real AI model does not use this file.
 */
export const larkmereWords: Words = {
  /** Well written, to correct what is almost right. */
  spelling: [
    'bedroom', 'bedrooms', 'kitchen', 'bathroom', 'bathrooms', 'hallway', 'ceiling', 'ceilings', 'cabinet', 'cabinets', 'living', 'dining', 'painting', 'painted', 'discount', 'address', 'interior', 'exterior', 'insured', 'warranty',
    'cuarto', 'cuartos', 'cocina', 'comedor', 'pasillo', 'recamara', 'recamaras', 'dormitorio', 'dormitorios', 'habitacion', 'habitaciones', 'gabinete', 'gabinetes', 'puerta', 'puertas', 'techos', 'paredes', 'descuento', 'direccion', 'pintar', 'pintura', 'garantia', 'cotizacion',
  ],

  /** Changed before reading: in one language a word can hide another. */
  before: [
    [/\bcuartos? de banos?\b/g, 'bano'],
    [/\b(?:cuarto|area) de (?:lavado|lavanderia|juegos|tv|tele|servicio)\b/g, 'sideroom'],
    [/\b(?:laundry|mud|sun|play|game|tv|media|bonus|utility|storage|exercise) ?rooms?\b/g, 'sideroom'],
    [/\b(?:bano y medio|(?:one and a half|1 1\/2|1\.5) bath(?:room)?s?)\b/g, '2 bathrooms'],
    [/\b(half|medio|powder) (bath(room)?|bano|room)s?\b/g, 'bathroom'],
    [/\b(kitchen|cocina) (cabinets?|cupboards?|gabinetes?|muebles)\b/g, 'cabinets'],
    [/\b(gabinetes|muebles|alacenas|anaqueles|cabinets|cupboards) (de|en|of|in) (la |the |mi |my )?(cocina|kitchen)\b/g, 'cabinets'],
    [/\b(living|sala) (and|y|\/|-|&|,) ?(dining|comedor)( rooms?)?\b/g, 'living and dining'],
    [/\bsala[ -]?comedor\b/g, 'sala y comedor'],
    [/\bgarage doors?\b|\bpuertas? (?:del|de la|de) (?:garaje|garage|cochera)\b/g, 'garage'],
    [/\by (?:el|la) de (?:(?:mi|mis|nuestr[oa]|los|las|la|el) )?(?:hij[oa]s?|nin[oa]s?|mama|papa|abuel[oa]s?|herman[oa]s?|bebe)\b/g, 'y un cuarto'],
    [/\band (?:my |our |the )?(?:son|daughter|kid|boy|girl|mom|mother|baby)(?:'?s)(?= *(?:$|[,.;!?]| too\b| as well\b| please\b))/g, 'and one bedroom'],
  ],

  items: {
    cabinet: /\bcabinets?\b|\bcupboards?\b|\bgabinetes?\b|\balacenas?\b/,
    bedroom: /\b(?:master |guest |kids'? |kid's |main |spare )?bed(?:room| room)?s?\b|\bbdrms?\b|\bnurser(?:y|ies)\b|\bmaster\b|\bguest room\b|\bkids'? rooms?\b|\bcuart(?:it)?os?\b|\bhabitacion(?:es)?\b|\brecamaras?\b|\bdormitorios?\b|\balcobas?\b/,
    living: /\bliving(?: ?rooms?)?\b|\blounge\b|\bfamily rooms?\b|\bgreat room\b|\bden\b|\bsalas?\b|\bsalon\b/,
    dining: /\bdining(?: ?rooms?)?\b|\bcomedor(?:es)?\b/,
    kitchen: /\bkitchens?\b|\bcocinas?\b/,
    bathroom: /\bbath(?:room| room)?s?\b|\bwashrooms?\b|\btoilets?\b|\bbanos?\b/,
    hallway: /\bhall(?:way)?s?\b|\bcorridors?\b|\bentryway\b|\bfoyer\b|\bpasillos?\b|\bcorredor(?:es)?\b|\brecibidor\b/,
    office: /\boffices?\b|\bstudy\b|\boficinas?\b|\bestudios?\b/,
    room: /\b(?:side)?rooms?\b|\bespacios\b|\b(?:un|1) espacio\b|\bambientes?\b|\bpiezas?\b/,
    door: /\bdoors?\b|\bpuertas?\b/,
    deck: /\bdecks?\b|\bterrazas?(?: de madera)?\b/,
    fence: /\bfences?\b|\b(?:una|la|mi|nuestra|las|unas) cercas?\b|\bcercas?\b(?! de)|\bvallas?\b|\bverjas?\b/,
  },

  flags: {
    ceilings: /\bceilings?\b|\btechos?\b|\bcielos? ?rasos?\b|\btumbados?\b|\bplafon(?:es)?\b/,
    trim: /\btrims?\b|\bbaseboards?\b|\bmold?ings?\b|\bcrown\b|\bzocalos?\b|\bmolduras?\b|\brodapies?\b|\bguardapolvos?\b|\bbarrederas?\b/,
  },
  only: /\b(?:just|only) (?:the )?walls\b|\bwalls only\b|\b(?:solo|solamente|nada mas|unicamente) (?:las )?paredes\b|\bparedes (?:solo|nada mas|solamente)\b/,

  /** All of it, without saying what there is inside. */
  whole: /\b(?:\d+|several|multiple|some|a few|varios|varias|unos|unas) (?:units|apartments|condos|houses|homes|apartamentos|departamentos|casas)\b|\b(?:whole|entire|all (?:of )?(?:the|my)|complete) (?:house|home|apartment|apt|condo|place|interior|flat|unit)\b|\b(?:my|the|our|a|an|this) (?:(?:whole|entire|new|old|small|big|little|rental|first|current|vacant|empty|two|three|2|3|story|storey|parents'?|\w+'s|\w+-?bedroom)[- ]){0,3}(?:house|home|apartment|apt|condo|flat|townhouse|place)\b|\b(?:toda|completa|entera)\b.{0,12}\b(?:casa|vivienda|oficina)\b|\btodo (?:el|mi) (?:departamento|depa|apartamento|piso|interior)\b|\b(?:mi|la|una|nuestra) casa\b|\b(?:mi|el|un|nuestro) (?:departamento|depa|apartamento)\b|\b(?:some|the|a few|my|unas|las|mis|algunas) (?:walls|paredes)\b/,
  home: /\b(\d+|one|two|three|four|five|un|una|dos|tres|cuatro|cinco)[ -]?(?:bed(?:room)?s?|br|bdrm)[ ,/&-]*(?:and )?(?:(?:\d+(?:\.5)?|one|two|three)[ -]?(?:bath(?:room)?s?|ba)\b[ ,]*)?(?:house|home|apartment|apt|condo|flat|townhouse|unit|place)\b|\b(?:casa|departamento|depa|apartamento|piso)(?: \w+)? de (?:\d+|un|dos|tres|cuatro|cinco) (?:cuartos?|habitaciones|recamaras|dormitorios)\b/,

  /** Work of a painter that is not in the price list: a person puts the price. */
  other: [
    [/\b(?:outside|outdoors?|exterior|siding|stucco|facade|fachadas?|afuera|por fuera)\b/, { en: 'Outside of the house', es: 'Exterior de la casa' }],
    [/\bwall ?paper\b|\bpapel (?:tapiz|pintado|de colgadura|mural)\b|\btapiz\b/, { en: 'Wallpaper removal', es: 'Quitar el papel tapiz' }],
    [/\bpopcorn\b|\btexture(?:d)?\b|\btextura\b/, { en: 'Ceiling texture', es: 'Textura del techo' }],
    [/\bdry ?wall\b|\bsheet ?rock\b|\bholes?\b|\bpatch(?:ing)?\b|\bcracks?\b|\bplaster\b|\btablaroca\b|\bdrywall\b|\bgypsum\b|\bhuecos?\b|\bagujeros?\b|\bgrietas?\b|\bresanar?\b|\bempastar?\b|\byeso\b/, { en: 'Wall repairs', es: 'Reparación de paredes' }],
    [/\bgarages?\b|\bcocheras?\b|\bgarajes?\b/, { en: 'Garage', es: 'Garaje' }],
    [/\bbasements?\b|\bsotanos?\b/, { en: 'Basement', es: 'Sótano' }],
    [/\bstair(?:s|case|cases|well|wells)?\b|\brailings?\b|\bbanisters?\b|\bescaleras?\b|\bbarandas?\b|\bpasamanos\b/, { en: 'Stairs', es: 'Escalera' }],
    [/\bclosets?\b|\bpantry\b|\broperos?\b|\barmarios?\b|\bdespensas?\b/, { en: 'Closets', es: 'Clósets' }],
    [/\b(?:paint|repaint|refinish|pintar?|pintan|pinten|laquear) (?:my |the |some |old |mis |los |unos |de )*(?:furniture|muebles|dresser|tables?|chairs?|mesas?|sillas?|comoda)\b/, { en: 'Furniture', es: 'Muebles' }],
    [/\bmurals?\b|\bmurales?\b|\baccent wall\b|\bfeature wall\b|\bpared de acento\b/, { en: 'Special walls', es: 'Paredes especiales' }],
    [/\bpressure wash(?:ing)?\b|\bpower wash(?:ing)?\b|\bhidrolavado\b/, { en: 'Pressure washing', es: 'Lavado a presión' }],
    [/\bwindow (?:frames?|sills?|trim)\b|\bmarcos? de (?:las )?ventanas?\b/, { en: 'Window frames', es: 'Marcos de ventanas' }],
    [/\bsheds?\b|\bpergolas?\b|\bgazebos?\b|\bporch(?:es)?\b|\bbalcon(?:y|ies|es)?\b|\bpatio\b/, { en: 'Outside structures', es: 'Estructuras exteriores' }],
  ],

  notOurs: /\bplumb\w*|\bfontaner\w*|\bplomer\w*|\belectric(?:ian|al|ista|idad)\b|\broof(?:ing)? (?:repair|leak|replacement)|\b(?:fix|repair|replace) (?:my |the |a )?roof\b|\b(?:reparar|arreglar|cambiar) (?:el |mi |un )?techo\b|\bgoteras?\b|\btiles?\b|\btiling\b|\bazulejos?\b|\bbaldosas?\b|\bfloor(?:ing|s)? (?:install|replace)|\binstall(?:ing)? (?:the |new |a )?(?:floors?|flooring|cabinets?|kitchen|doors?|windows?)\b|\binstalar (?:el |los |las |un |una )?(?:piso|pisos|puertas?|ventanas?|gabinetes?)\b|\bclean(?:ing)? (?:my |the |service|lady|house)|\blimpieza de (?:la )?casa\b|\blandscap\w*|\blawn\b|\bjardiner\w*|\bcar\b|\bauto(?:movil)?\b|\bcarro\b|\bcoche\b|\bmovers\b|\bmoving (?:company|service)\b|\bmudanza\b|\bleak(?:s|y|ing)?\b|\bpipes?\b|\bfaucets?\b|\btuberias?\b|\bfugas?\b|\bgrifos?\b|\bfurnace\b|\bair condition\w*|\baire acondicionado\b|\bportraits?\b|\bretratos?\b/,

  topics: [
    ['insured', /\binsur\w+|\blicen[cs]\w+|\bbonded\b|\bliability\b|\bseguros? (?:de|contra|para)|\btienen seguro|\baseguran|\basegurad[oa]s?\b|\blicencias?\b/],
    ['warranty', /\bwarrant\w+|\bguarant\w+|\bgarantia\w*|\bgarantizan\b|\bif (?:it|the paint) peels\b/],
    ['process', /\bhow (?:does|do) (?:this|it|that|the process|you guys) work\b|\bwhat(?:'s| is) the process\b|\bcomo funciona\w*\b|\bcomo es el proceso\b|\bcomo trabajan\b/],
    ['services', /\b(?:what|which) (?:services|kinds? of (?:work|jobs?|painting)|type of (?:work|jobs?|painting))\b|\bwhat (?:do|can|else do|else can) you (?:guys |also )?(?:do|offer|paint)\b(?! (?:with|about|if|when|for)\b)|\b(?:que|cuales) (?:tipos? de )?(?:servicios|trabajos)\b|\bque (?:mas |tipo de trabajos? |cosas )?(?:hacen|ofrecen|pintan)\b|\ba que se dedican\b|\bdo you do (?:any )?(?:commercial|residential|offices?)\b|\bhacen (?:trabajos? )?(?:comercial(?:es)?|residencial(?:es)?|oficinas)\b/],
    ['payment', /\b(?:a )?donde (?:te |les |le )?(?:pago|deposito|transfiero)\b|\bwhere (?:do|can|should) i (?:pay|send|transfer|deposit)\b|\b(?:how|when|do|can) (?:do |can |should )?(?:i|we) pay\b|\bpayment (?:methods?|options?|plans?|terms?)\b|\bdeposits?\b|\bup ?front\b|\binstall?ments\b|\bfinanc\w+|\bcredit cards?\b|\b(?:take|accept) (?:cards?|cash|checks?|visa|venmo|zelle)\b|\b(?:como|cuando) (?:se )?(?:les |te |le )?(?:pago|paga|pagar|pagamos)\b|\bformas? de pago\b|\banticipos?\b|\badelantos?\b|\btarjetas?\b|\bacept\w+ (?:tarjetas?|efectivo|transferencias?)\b|\bfinanciamiento\b|\ben (?:cuotas|partes|(?:dos|tres|2|3|varios) pagos)\b|\ba plazos\b/],
    ['paint', /\b(?:bring|provide|supply|supplies|traen?|llevan?|ponen?)\b.{0,12}\b(?:paint|pintura|materials?|materiales)\b|\b(?:is|does|are)? ?(?:the )?(?:paint|materials?|supplies) (?:is |are )?included\b|\b(?:includes?|incluyen?) (?:the |la |los )?(?:paint|materials?|pintura|materiales)\b|\b(?:do|should) i (?:have to |need to )?(?:buy|supply|provide|choose|pick)\b.{0,16}\bpaint\b|\b(?:what|which) (?:kind of |type of |brand of |brands of )?(?:paint|brands?)\b|\bsherwin\b|\bbenjamin moore\b|\bbehr\b|\bhow many coats\b|\btwo coats\b|\bcolou?rs?\b|\bsamples?\b|\bque (?:tipo de |marca de |marcas? )?(?:pintura|marcas?)\b|\b(?:la pintura|los materiales) (?:esta|estan|va|van|viene|vienen) inclu\w+|\bincluye (?:la )?(?:pintura|material\w*)\b|\bcuantas manos\b|\bwhat(?:'s| is| does it)? (?:it )?includ\w*\b|\bque incluye\b|\bcolor(?:es)?\b|\bmuestras?\b|\btengo que comprar\b|\b(?:ponen|traen|llevan|incluyen) (?:la pintura|los materiales)\b|\bdo you (?:bring|supply|provide|buy) (?:the |your )?(?:own )?(?:paint|materials?)\b/],
    ['duration', /\bhow (?:long|many days)\b(?! (?:have|has|had|ago)\b| (?:is|are) (?:it|this|that|the|your) ?(?:quote|price|offer|estimate)? ?(?:good|valid)\b)|\bhow fast\b|\bcuanto (?:tiempo |se )?(?:tarda\w*|demora\w*|dura\w*|toma\w*|se (?:tarda|demora)\w*)\b|\bcuantos dias\b|\bcuanto tiempo\b/],
    ['dates', /\b(?:what|which) days? (?:do you have|are (?:free|open|you free)|can you)\b|\bopen(?:ings?| slots?| days?)\b|\b(?:que|cuales) (?:dias?|fechas?) (?:tienen|hay|tendrian|pueden|estan)\b|\b(?:dias|fechas) (?:libres|disponibles)\b|\bwhen (?:can|could|would|are) (?:you|they|the crew) (?:guys )?(?:start|come|able|available|begin|do it)\b|\bhow soon\b|\bavailab\w+|\bnext opening\b|\bcuando (?:pueden|podrian|puedes|podrias) (?:empezar|venir|comenzar|iniciar|hacerlo)\b|\b(?:earliest|soonest) (?:you|date|day|time)\b|\btendrian (?:espacio|cupo|fecha)\b|\bcuando (?:empiezan|empezarian|arrancan|comienzan|inician)\b|\bwhen (?:do|would|will) you (?:guys )?start\b|\bdisponib\w+|\bque tan pronto\b|\bpara cuando\b/],
    ['hours', /\b(?:working |business |office |opening )hours\b|\bwhat (?:time|days) (?:do|are) you\b|\bdo you (?:guys |also )?(?:work|paint|come|operate) (?:on |in the )?(?:the )?(?:weekends?|saturdays?|sundays?|evenings?|nights?|holidays?)\b|\b(?:pintan|vienen|atienden) (?:los |el |en )?(?:fines? de semana|sabados?|domingos?|feriados?)\b|\bopen (?:on )?(?:weekends?|saturdays?|sundays?|today|now|tomorrow)\b|\bare you open\b|\bhorarios?\b|\ba que hora\b|\b(?:in|during) the (?:afternoon|morning|evening)\b|\b(?:por|en) la (?:tarde|noche|manana)\b|\btrabajan (?:los |el |en )?(?:fines? de semana|sabados?|domingos?|dias)\b|\babren\b|\bestan abiertos\b/],
    ['area', /\b(?:do|are) you (?:guys )?(?:serve|cover|work in|come to|based|located|near|around)\b|\bservice area\b|\bharrow bay\b|\bhacen (?:trabajos?|servicios?) en\b|\bwhere are you\b|\b(?:based|located) where\b|\bwhere (?:are|r) (?:you|u)(?: guys)? (?:based|located|at)\b|\b(?:do you|you) (?:travel|go) to\b|\bwhat areas?\b|\b(?:trabajan|atienden|cubren|llegan|van|vienen) (?:en|a|hasta|por)\b(?! (?:la|el|los|las) (?:semana|noche|tarde|manana|sabado|domingo))|\bdonde (?:estan|trabajan|quedan|se encuentran)\b|\bque zonas?\b|\bzona de (?:trabajo|servicio)\b/],
    ['small', /\bsmall (?:jobs?|projects?|works?)\b|\bminimum\b|\bjust one room\b|\btrabajos? (?:pequen|chic)\w+\b|\bminimo\b/],
    ['estimate', /\bfree (?:quote|estimate|consultation|visit)s?\b|\b(?:is|are) (?:the )?(?:quote|estimate|visit)s? free\b|\bcharge for (?:the |a )?(?:quote|estimate|visit)\b|\b(?:come|someone|somebody) (?:and |to |over |by |out |over to |by to |out to )?(?:see|look|measure|check|give|do an estimate)\b|\b(?:cotizacion|presupuesto|visita|estimado) (?:es |tiene costo|gratis|sin costo)|\bcobran por (?:la )?(?:cotizacion|visita|cotizar)\b|\bpueden venir a (?:ver|medir)\b/],
    ['furniture', /\bfurniture\b|\bmove (?:the |my |our )?(?:couch|bed|stuff|things|sofa)\b|\bcover (?:the |my )?floors?\b|\bprotect\b|\bmuebles\b|\bmover (?:las |mis )?(?:cosas|camas?)\b|\bprotegen\b|\btapan\b|\bcubren (?:los|el)\b/],
    ['pets', /\b(?:is|are) (?:the|your|this) paints? (?:safe|ok|okay|toxic|non.?toxic|healthy)\b|\bsafe for\b|\btoddlers?\b|\bchildren\b|\bes segura la pintura\b|\bpintura (?:es )?segura\b|\bpets?\b|\bdogs?\b|\bcats?\b|\bfumes\b|\bsmells?\b|\bodou?rs?\b|\btoxic\b|\bbab(?:y|ies)\b|\bpregnan\w+|\bkids (?:safe|be)\b|\bmascotas?\b|\bperr[oa]s?\b|\bgat[oa]s?\b|\bolor(?:es)?\b|\bhuele\b|\btoxic[ao]s?\b|\bbebes?\b|\bembarazada\b|\bninos\b/],
    ['home', /\bnot (?:be |going to be |gonna be )?(?:at )?home\b|\b(?:nobody|no one)(?:'s| is| will be)? (?:be )?(?:at )?home\b|\bno (?:estoy|estare|estaremos|voy a estar|vamos a estar)\b|\bsi no estoy\b|\bno hay nadie\b|\b(?:have to|need to|should i|must i) (?:be|stay)(?: at)?(?: home| there)\b|\bbe (?:at )?home\b|\bleave (?:you )?(?:a |the )?keys?\b|\btengo que (?:estar|quedarme)\b|\bestar en (?:la )?casa\b|\bdejar(?:les)? (?:la |las )?llaves?\b/],
    ['crew', /\bjust you\b|\bhow big is (?:your|the) (?:team|crew|company)\b|\b(?:one|two) (?:person|people) or\b|\bcuantos son (?:ustedes|en el equipo)\b|\btrabaja(?:s)? solo\b|\bwho (?:comes|will|is coming|does the work|are the painters)\b|\bsub ?contract\w*|\bhow many (?:people|painters|workers)\b|\bbackground check\w*|\bquien(?:es)? (?:viene|vienen|hace|hacen|va|van)\b|\bsubcontrat\w+|\bcuantas personas\b|\bcuantos pintores\b/],
    ['cancel', /\bcancell?ation (?:policy|fee)\b|\bcan i (?:cancel|change|reschedule)\b.{0,20}\b(?:later|if|for free)\b|\bif i (?:cancel|need to cancel|change my mind)\b|\bpolitica de cancelacion\b|\bsi (?:cancelo|tengo que cancelar|cambio de opinion)\b|\bcobran por cancelar\b/],
    ['languages', /\b(?:prefer|rather|prefiero)\b.{0,24}\b(?:spanish|english|espanol|ingles)\b|\b(?:speak|talk) (?:in )?(?:spanish|english|french)\b|\bhablan? (?:en )?(?:ingles|espanol)\b|\bin spanish\b|\ben espanol\b/],
    ['why', /\bdo you (?:really )?(?:need|have to have) (?:my|the|an?) (?:address|name)\b|\bnecesitan? (?:mi|la|el) (?:direccion|nombre)\b|\bmy (?:personal )?(?:data|info(?:rmation)?|details)\b|\bmis datos\b|\bprivacy\b|\bprivacidad\b|\bwhy do you (?:need|want|ask)\b|\bwhat do you need (?:it|that|my)\b|\bi(?:'d| would) rather not\b|\bpor que (?:necesitan?|piden?|quieren?|me piden?)\b|\bpara que (?:necesitan?|quieren?|piden?)\b|\bprefiero no\b/],
    ['advice', /\bwhat do (?:most )?(?:people|others|customers|clients) (?:usually |normally )?(?:do|choose|pick|get)\b|\bque (?:hace|elige|escoge|pide)n? (?:normalmente |casi siempre )?(?:la mayoria|la gente|los clientes)\b|\bwhatever you (?:recommend|suggest|think)\b|\bup to you\b|\blo que (?:me |nos )?(?:recomiend\w+|sugier\w+|aconsej\w+)\b|\bcomo (?:tu |usted )?(?:veas?|digas?|creas?)\b|\bwhat (?:do|would) you (?:recommend|suggest|think|advise)\b|\b(?:is it|are they) worth\b|\bshould (?:i|we)\b(?=.{0,30}\b(?:ceilings?|do|paint)\b)|\bque (?:me )?(?:recomiend\w+|aconsej\w+|suger\w+|sugier\w+)\b|\bdo they need (?:it|to be)\b|\bvale la pena\b|\b(?:me )?conviene\b/],
    ['prices', /\bprice list\b|\b(?:what are|whats|what's) (?:your|the) (?:prices?|rates?)\b|\bhow much (?:do|would|is|does|are|for)\b|\bhow much\b|\b(?:costs?|prices?|rates?|pricing)\b|\bper (?:room|square|sq|hour)\b|\bcuanto (?:mas )?(?:cobran|cuesta|sale|vale|seria|cobrarian|me cobran|cobra)\b|\bprecios?\b|\btarifas?\b|\bcostos?\b|\bpor (?:cuarto|metro|hora)\b|\blista de precios\b/],
  ],
};
