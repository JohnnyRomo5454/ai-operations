import { daysBetween, itemOf, local, type Ask, type Both, type Cents, type Job, type Lang, type Ms, type PersonWhy, type ReadInput, type Reading, type Slot, type Want } from '@operations/engine';
import { corrected, faceless, languageOf, norm, number, straight } from './text.ts';
import { dateIn } from './dates.ts';
import { addressIn, nameIn, withoutAddress } from './contact.ts';

/** How people name the things of a trade. Each company of the demo has its own. */
export type Words = {
  spelling: readonly string[];
  before: readonly (readonly [RegExp, string])[];
  items: Record<string, RegExp>;
  flags: Record<string, RegExp>;
  only: RegExp;
  whole: RegExp;
  home: RegExp;
  other: readonly (readonly [RegExp, Both])[];
  notOurs: RegExp;
  topics: readonly (readonly [string, RegExp])[];
};

const YES = /^(?:oh |um |hey |hi |hola |ah |pues |bueno |and |y )?(?:yes|yeah|yep|yup|ya(?=[.!, ]*$|[,.!] | (?:please|sure|ok|okay|let's|lets|sounds|that|dale|va|pues|esta (?:bien|perfecto))\b)|sure|of course|absolutely|definitely|ok(?:ay|ey)?|correct|right|please|perfect|great|good|cool|excellent|awesome|alright|yea|yessir|for sure|affirmative|go for it|why not|i guess(?: so)?|i think so|okie|k+(?=[.! ]*$)|bueno(?=[.!, ]*$)|mejor si|si+|sip|sipi|claro|dale|por supuesto|desde luego|correcto|perfecto|excelente|genial|obvio|vale|va|listo|asi es|por favor)\b|^(?:both|all of (?:it|them)|everything|ambos|todo|tambien|tmb)\b(?:[.! ]*$| ?,| (?:los|the) (?:techos|ceilings))/;
/** A yes that comes after something else: "Sorry, I was away. Yes, let's do it", "my wife says yes". Without its accent, "si" is also "if", so it needs a comma or the end. */
const YES_LATER = /[.!?,;\n] ?(?:y |and |so |asi que )?(?:(?:yes|yeah|yep|sure|claro|dale|ok|okay|perfect|perfecto)\b(?! (?:but|pero)\b)|si(?=,|[.! ]*$))|\b(?:says?|said|dice|dijo|dicen) (?:que )?(?:yes|si|ok|okay)[.! ]*$/;
/** "Ok, thanks" after a quote says that it arrived, and not that they want it. */
const RECEIVED = /^(?:(?:ok(?:ay|ey)?|great|good|cool|perfect|excellent|nice|awesome|alright|got it|perfecto|excelente|genial|listo|bueno|vale|muy bien|recibid[oa]|(?:many |muchas |mil )?(?:thanks?(?: you)?|thx|ty|gracias)(?: (?:so much|a lot|very much|again|de nuevo))?)\b[,.! ]*)+$/;
const NO = /^(?:oh |um |hey |pues |bueno |mm+ )?(?:(?:absolutely|definitely|of course|certainly|probably|maybe|i guess|i think|sure) not\b|(?:claro|por supuesto|desde luego|obvio|creo) que no\b|no+(?! (?:se|estoy|lo se|idea|sure|clue|problem\w*|worries|doubt|hay (?:problema|drama)|pasa nada|te preocupes))|nope|nah|not (?!sure)(?:really|now|this time|needed|necessary)|negative|don't|dont|para nada|ninguno|mejor no)\b/;
/** "Add them", "skip those": yes and no to what was asked, without saying the word. */
const WITH_THEM = /^(?:please |porfa |por favor )?(?:add|include|do|paint|throw in|with) (?:them|those|it|that|both)\b|^(?:agreg|inclu|anad|pint|pon)[a-z]*l[oa]s?\b|^con (?:ellos|eso|todo)\b/;
const WITHOUT_THEM = /^(?:please |porfa |por favor )?(?:skip|leave|drop|remove|exclude|forget|without) (?:them|those|it|that)\b|^(?:dej|quit|sac|omit)[a-z]*l[oa]s?\b|^sin (?:ellos|eso)\b/;
/** The no comes at the end: "they were painted last year, so no". */
const NO_AT_LAST = /\b(?:so|entonces|asi que|pues) no\b|[, ]no[.! ]*$/;
/** A yes in the middle of a sentence: "they look bad, so yes". */
const YES_AT_LAST = /(?:[,.;!] ?|\band |\by |\bso |\bso, )(?:yes|si|sure|claro|yeah)\b/;
const REFUSES = /\b(?:not|don't|dont|won't|never|nunca|ya no)\b(?! (?:problem|doubt))/;
/** They want an opinion, or they have one. It is a question although it does not look like it. */
const OPINION = /\b(?:prefer|rather|prefiero|recommend|suggest|recomiend\w+|sugier\w+|aconsej\w+)\b/;
const ACCEPT = /\b(?:that|it)(?:'ll| will)? works?\b(?! out)|\b(?:let's|lets|let us) (?:do|go|start|book|proceed|move)\b|\bgo ahead\b|\bi(?:'?ll| will)? (?:accept|take it|agree|approve)\b|\bwhat(?:'s| is)? next\b|\bnext steps?\b|\bhow do we (?:proceed|start)\b|\b(?:i(?:'m| am)|we(?:'re| are)) ready\b(?! (?:yet|to (?:talk|decide)))|\bready to (?:go|start|book)\b|\b(?:i )?(?:like|love) it\b|\bi(?:'m| am) (?:very |really )?interested\b|\bme interesa\b(?! (?:saber|preguntar|ver|otr))|\bque sigue\b|\bcomo (?:seguimos|procedemos)\b|\b(?:estoy|estamos) list[oa]s?\b|\bme (?:gust|encant)[ao]\b|\b(?:sounds|looks) (?:good|great|fine|perfect)\b|\bapproved?\b|\baccepted?\b|\bbook (?:it|me|us)\b|\bsign me up\b|\bwe(?:'re| are) (?:good|in)\b|\bi(?:'m| am) in\b|\bdeal\b|\bproceed\b|\bdo it\b|\bi want to (?:go ahead|proceed|book|hire)\b|\bworks for (?:me|us)\b|\bacepto\b|\bquer(?:emos|iamos|ia) (?:seguir|continuar|hacerlo|contratar\w*|avanzar)\b|\b(?:agend[ae]|reserv[ae]|program[ae])(?:n)?(?:lo|la|me|nos|melo|noslo)\b|\baceptamos\b|\bacepta(?:da|do)\b|\bde acuerdo\b|\badelante\b|\bsigamos\b|\bhag(?:amos|amosle|anlo)\b|\bprocedamos\b|\bme parece (?:bien|perfecto|justo)\b|\besta (?:muy )?(?:bien|perfecto|excelente)\b|\bquiero (?:seguir|continuar|contratar\w*|agendar)\b|\btrato hecho\b|\bcuenten conmigo\b|\baprobad[oa]\b|\bme sirve\b/;
const DECLINE = /\bya tengo (?:pintor|a (?:alguien|otr[oa])|quien|otr[oa])\b|\balready (?:have|got|hired|found) (?:a |an )?(?:painter|someone|somebody|another|guy|contractor|company)\b|\bya l[oa]s? (?:hice|hicimos|hicieron|pinte|pintamos|pintaron|resolv\w+|solucion\w+)\b|\bya (?:pinte|pintamos|pintaron)\b|\b(?:already|got it) done\b|\bsome(?:one|body) else (?:did|is doing|will do) it\b|\bnot interested\b|\bno,? thank(?:s| you)\b|\b(?:found|hired|went with|going with|chose) (?:someone|somebody|another|a different)\b|\bchanged? (?:my|our) minds?\b|\bi(?:'ll| will) pass\b|\bno longer (?:need|want|interested)\b|\bdo it (?:ourselves|myself|on (?:my|our) own)\b|\bdecided (?:not|against)\b|\bnot (?:going to|gonna) (?:do|go)\b|\b(?:ya )?no (?:lo |la |los )?(?:voy|vamos) a (?:hacer|seguir|contratar|pintar)\w*\b|\bdecidi(?:mos)? (?:que )?no\b|\bal final no\b|\bya no\b(?! (?:se|tengo|pued\w+|podr\w+|vengan))|\bdon't need (?:it|this|you)\b|\bno,? gracias\b|\bno me interesa\b|\bya no (?:quiero|necesito|me interesa|lo necesito)\b|\bya (?:contrate|consegui|encontre)\b|\bcambie de opinion\b|\bvoy a pasar\b|\bmejor no\b/;
const LINES = /\bbreak ?(?:it |that |this |the (?:cost|price|quote) )?down\b|\bbreakdown\b|\bitemi[sz]ed?\b|\bline by line\b|\bdetailed\b|\b(?:the|more) details?\b|\bdesglos\w+\b|\bdetall\w+\b|\bwhat does (?:it|that|this) include\b|\bque incluye\b/;
const UNSURE = /\b(?:not|n't) (?:really |very |so )?sure\b|\bi (?:don't|dont|do not) know\b|\bno (?:lo )?se\b|\bno estoy segur[oa]\b|\bno idea\b|\bni idea\b|\bdepends\b|\bdepende\b/;
const NEWS = /\bany (?:news|updates?|word|progress)\b|\b(?:is|are) (?:it|the quote|my quote) ready\b|\bstill (?:there|waiting(?! (?:for|on) (?:an?other|more|other|two|a few|some)\b)|checking)\b|\bwhere is (?:my|the) quote\b|\bwhen (?:will|do|would|can|should) i (?:get|have|receive|see|expect)\b|\b(?:alguna|hay) (?:novedad(?:es)?|noticias?)\b|\bya (?:esta|tienen|tienes)\b.{0,14}\b(?:list[oa]|cotizacion)\b|\bque paso con\b|\bcuando (?:me )?(?:llega|llegaria|mandan|envian|tendria|tendre|recibo|recibire)\b(?! (?:el equipo|los pintores))|\bsiguen ahi\b/;
const VISIT = /\bstill (?:on|coming)\b|\bsigue (?:en pie|firme|agendad[oa])\b|\bsiempre vienen\b|\b(?:what time|what day|which day|when) (?:do|are|will|does|is) (?:they|you|the crew|the painters?|my|the)\b|\bwhat (?:day|time) (?:is|was) (?:it|my)\b|\b(?:confirm|remind me)\b|\ba que hora (?:llegan|vienen|es|empiezan)\b|\bcuando (?:llegan|vienen|es|empiezan)\b|\bque dia (?:es|era|fue|quedo|vienen|quedamos)\b/;
const LATER = /^h+m+[.!, ]*$|\bwaiting (?:for|on) (?:an?other|more|other|two|a few|some) (?:quotes?|estimates?|bids?|prices?)\b|\besperando (?:otras?|mas|unas|un par de) (?:cotizacion(?:es)?|presupuestos?|precios?)\b|\b(?:to|will|we'll|i'll|gonna) wait\b(?! for (?:the|your|my|you|them|it|that)\b)|\besperar (?:a |hasta |al |un )|\b(?:ya|luego) (?:veremos|vemos)\b|\bwe(?:'ll| will) see\b|^m{2,}[.!, ]*$|^\.{2,}$|\bthink about it\b|\bthink it over\b|\blet me (?:think|check|talk|see|ask)\b|\bget back to you\b|\b(?:need|have|want) to (?:talk|check|speak|discuss)\b.{0,24}\b(?:wife|husband|partner|landlord|boss|family|roommates?|him|her|them)\b|\b(?:maybe|not) (?:later|right now|yet)\b|\bin a (?:few|couple)(?: of)? (?:days|weeks)\b|\bgive me (?:a |an |some |until |till )?(?:few |couple |couple of )?(?:day|days|time|week|weeks|hour|minute|moment|tomorrow|monday)\b|\bdame (?:un|unos|una|hasta)\b|\b(?:need|have|want) to (?:check|look|see|ask|confirm)\b|\bhold (?:that|the|this) price\b|\bhow long is (?:(?:it|this|that|the|your) ?)(?:quote |price |offer |estimate )?(?:good|valid)\b|\bsleep on it\b|\bconsult\w+ con\b|\bcuanto tiempo vale\b|\bhasta cuando (?:vale|es valida)\b|\b(?:te|se) l[oa]s? (?:doy|paso|mando|digo|envio)\b.{0,12}\b(?:despues|luego|mas tarde|manana)\b|\b(?:tell|give|send) (?:it |that |you )*(?:later|tomorrow)\b|\bi(?:'ll| will) let you know\b|\blo (?:pienso|voy a pensar|consulto|platico|hablo|converso)\b|\bdejame (?:pensar\w*|ver|consultar\w*|revisar\w*|hablar\w*)\b|\b(?:te|les|le) (?:aviso|confirmo|digo)\b|\b(?:tengo|necesito) (?:que )?(?:hablar|consultar|pensar|platicar|conversar)\w*\b|\bmas (?:tarde|adelante)\b|\btodavia no\b|\baun no\b/;
const DISCOUNT = /\bdiscounts?\b|\bcheaper\b|\b(?:lower|reduce|drop|better|best) (?:the |your |that )?(?:price|quote|cost|deal|offer)\b|\bcome down\b|\bbring (?:it|that|the (?:price|cost|total)) down\b|\b(?:bajar|bajan|bajen|bajarle|bajarlo)\b.{0,14}\b(?:precio|poco|algo)\b|\btoo (?:expensive|much|high|pricey)\b|\b(?:expensive|pricey|steep)\b|\bmore than (?:i|we) (?:expected|thought|wanted|have)\b|\b(?:another|other|someone|somebody|competitor)\b.{0,24}\b(?:quoted|charges?|offered|gave|gives|asks|does it|will do it)\b|\bmatch (?:that|it|this|the price|their price|\$? ?\d)|\bigual(?:ar|an|arian?|as|arias)\w*\b.{0,14}(?:precio|\$|\d)|\bbest price\b|\b(?:more than|over|above) (?:my|our) budget\b|\bmy budget is\b|\b(?:can't|cannot|can not) afford\b|\bout of (?:my|our) (?:budget|price range)\b|\bno (?:me |nos )?alcanza\b|\bfuera de mi presupuesto\b|\b(?:can|could|would) you do (?:it )?(?:for\b|\$? ?\d)|\bknock off\b|\bnegotia\w+\b|\bdescuentos?\b|\brebaj\w+\b|\bmas (?:barato|economico)\b|\bmejor precio\b|\blo menos\b|\bultimo precio\b|\b(?:caro|carito|costoso)\b|\bmas de lo que (?:esperaba|pensaba)\b|\botr[oa] (?:pintor|empresa|persona|compania|lado|lugar)\b.{0,16}\b(?:cobra\w*|ofrec\w*|hac\w*|pid\w*|cotiz\w*)\b|\b(?:muy|demasiado|bastante|algo|un poco) (?:caro|alto|costoso)\b|\bme lo (?:dejas?|dejan)\b|\bmenos precio\b|\bbajar\w* (?:el|un poco|de)?\b.{0,10}\bprecio\b|\bmi presupuesto es\b|\bnegociar?\b|\bregate\w*\b/;
const CANCEL = /\bcancel(?:led|ar|lo|en|emos|ado)?\b|\bcall (?:it|the whole thing) off\b|\bdon't come\b|\bno vengan\b|\bya no vengan\b|\banular\b/;
const MOVE = /\bsomething (?:came|has come) up\b|\b(?:me |nos )?surgio algo\b|\bse (?:me|nos) (?:complic\w+|hizo imposible|presento)\b|\b(?:puede|podria|podra) ser (?:el|otro|para|en)\b|\b(?:could|can) (?:it|we) (?:be|do|make it) (?:on )?(?:another|a different|next|mon|tue|wed|thu|fri|sat|sun)|\bre-?schedule\w*\b|\b(?:change|move|switch|push|postpone) (?:the |my |our |it |that )?(?:date|day|appointment|visit|booking|time|back|to)\b|\b(?:can't|cannot|can not|won't be able to) (?:make|do) (?:it|that|the)\b|\bdifferent (?:day|date|time)\b|\bpostpone\b|\b(?:cambiar|mover|pasar|correr|posponer|reagendar|reprogramar|aplazar)(?:lo|la|me)?\b.{0,14}\b(?:fecha|dia|cita|visita|hora|para|al)\b|\breagend\w+\b|\breprogram\w+\b|\bposponer\w*\b|\bno (?:puedo|podemos|podre|podremos|voy a poder)\b|\b(?:can't|cannot|can not|won't be able to) (?:do|make)\b|\bpush (?:it|that|the date) back\b/;
const OTHER_TIME = /\b(?:another|other|different|any other|more) (?:days?|dates?|times?|options?)\b|\bnone of (?:them|those|these)\b|\bneither\b|\bdon't work\b|\bdoesn't work\b|\botr[oa]s? (?:dias?|fechas?|horas?|horarios?|opcion(?:es)?)\b|\bningun[oa]\b|\bno me (?:sirven?|quedan?|funcionan?)\b|\bno (?:puedo|podemos)\b|\b(?:can't|cannot|can not) (?:do|make) (?:those|any|these|them|it)\b/;
const ANY = /\bsooner\b|\blo mas (?:pronto|rapido|temprano)\b|\b(?:any|whichever|whatever|either)\b(?: (?:one|day|time|of them|of those|works|is fine))?|\bi don't mind\b|\byou (?:choose|pick|decide)\b|\b(?:earliest|soonest|as soon as possible|asap|first available)\b|\bcualquiera?\b|\bme da igual\b|\b(?:el|la) que (?:sea|quieras|quieran|puedan)\b|\blo antes posible\b|\bcuanto antes\b|\bel mas (?:pronto|cercano)\b|\belijan?\b|\bcuando puedan\b/;
const ORDINAL: readonly RegExp[] = [/\b(?:first|1st|primer[oa]?)\b|^(?:#|option |opcion |la |el )?1\b/, /\b(?:second|2nd|segund[oa])\b|\b(?:middle|en medio|del medio)\b|^(?:#|option |opcion |la |el )?2\b/, /\b(?:third|3rd|tercer[oa]?|last|ultim[oa])\b|^(?:#|option |opcion |la |el )?3\b/];
const PAID = /^(?:all |its |it's )?paid[.! ]*$|^pagad[oa][.! ]*$|\b(?:just|already) (?:paid|payed|wired|transferred|deposited|sent (?:the |you )?(?:payment|money|transfer))\b|\bpaid (?:it|the invoice)\b|\bi(?:'ve| have)? ?(?:just |already )?(?:paid|sent (?:the |you )?(?:payment|money|transfer))\b|\bpayment (?:sent|done|made)\b|\bya (?:les |te |lo )?(?:pague|pagamos|transferi|deposite|hice (?:el pago|la transferencia))\b|\bpago (?:hecho|enviado|realizado)\b|\bacab(?:o|amos) de (?:pagar|transferir|depositar|hacer (?:el pago|la transferencia))\b/;
/** They have the invoice, and they say when. */
const PAY_LATER = /\b(?:i(?:'ll| will| can)|we(?:'ll| will)|going to|gonna|let me) (?:pay|transfer|send (?:it|the (?:money|payment|check)))\b|\b(?:te|les|le|se) (?:l[oa]s? )?(?:pago|deposito|transfiero)\b|\b(?:voy|vamos) a (?:pagar|depositar|transferir)\w*\b|\bpago (?:manana|el|la|despues|luego)\b/;

const STOP = /^(?:stop|unsubscribe|stopall|quit|end|baja|parar|alto)[.! ]*$|\bstop (?:texting|messaging|writing|contacting|calling|sending)\b|\b(?:don't|do not|dont) (?:text|message|contact|write|call)(?: to)? me\b|\bunsubscribe\b|\bremove me\b|\bleave me alone\b|\bno me (?:escrib\w+|contact\w+|mand\w+|envi\w+|llam\w+|molest\w+)\b|\bdej(?:a|en|e) de (?:escribir\w*|mandar\w*|molestar\w*)\b|\bquit(?:a|en)me de (?:la|su) lista\b/;
/** In trouble, whatever the business: a person has to see it now. */
const DANGER = /\b(?:want to die|kill (?:myself|me)|suicid\w*|hurt myself|end my life|quiero morir\w*|matarme|quitarme la vida)\b/;
const PERSON = /\b(?:talk|speak|chat|text) (?:to|with) (?:a |an |the |some ?|your )?(?:real |actual |live )?(?:person|human|one|body|owner|manager|boss|agent|representative|rep|somebody|someone|nora|supervisor)\b|\b(?:real|actual|live) (?:person|human)\b|\b(?:need|want|get me|give me) (?:a |an |the )?(?:person|human|manager|owner)\b|(?<!\bso )\bcall me\b(?! (?:when|if|once|before|at the|from the|dana)\b)|\bgive me a call\b|\bcan (?:i|you|someone|somebody) call\b|\b(?:hablar|comunicarme|conversar|platicar|chatear) con (?:una? |el |la |algun[oa]? )?(?:persona|humano|alguien|duen[oa]|encargad[oa]|gerente|asesor[a]?|jef[ea]|nora|representante)\b|\b(?:anyone|someone|somebody|anybody) (?:i|we) can (?:speak|talk|call)\b|\b(?:phone|contact) number\b|\bon the phone\b|\bnumero de (?:telefono|contacto)\b|\buna persona (?:real|de verdad)\b|\bpas\w*(?:me)? con (?:una? |el |la )?(?:persona|alguien|duen[oa]|encargad[oa]|humano|nora)\b|\bllam(?:a|e|en|ar)me\b|\bme (?:pueden|puede|puedes) llamar\b|\bque me llamen\b/;
const LEGAL = /\blawyers?\b|\battorneys?\b|\bsue\b|\bsuing\b|\blawsuit\b|\blegal action\b|\bsmall claims\b|\bpolice\b|\babogad[oa]s?\b|\bdemand(?:a|ar|arlos|are)\b|\bdenunci\w+\b|\bpolicia\b/;
const REFUND = /\brefunds?\b|\bmoney back\b|\breembols\w+\b|\bdevuel\w+\b.{0,16}\b(?:dinero|plata|pago)\b|\bdevolucion\b/;
const DAMAGE = /\bpintura en (?:el|la|mi|los|las|mis) (?:piso|suelo|alfombra|muebles?|sofa|carro|auto|coche|ropa|mesa|cortinas?)\b|\b(?:you|they|he|she|someone|somebody|painters?|crew|guys?|workers?|your \w+)\b.{0,24}\b(?:broke|broken|damaged|scratched|ruined|stained|spilled|cracked|dented|destroyed)\b|\b(?:paint|stain)s? (?:all over|on) (?:my|the|our) (?:\w+ )?(?:floors?|carpets?|couch|sofa|car|furniture|rug|table)\b|\b(?:me |nos )?(?:rompi(?:o|eron|ste)|dan(?:o|aron)|manch(?:o|aron)|ray(?:o|aron)|arruin(?:o|aron)|quebr(?:o|aron)|derram(?:o|aron))\b/;
/** Ugly words are a complaint when they are about the company, and not about the walls of who asks for a quote. */
const UGLY = /\b(?:terrible|awful|horribles?|worst|pesim[oa]s?)\b/;
const ABOUT_US = /\b(?:you|your|guys?|crew|painters?|service|company|job|work|experience|ustedes|su|sus|equipo|pintor(?:es)?|servicio|trabajo|empresa|atencion|this|esto|es|they|he|she|left|dejaron|hicieron|pintaron)\b/;
const COMPLAINT = /\b(?:fuck\w*|bullshit|asshole|idiots?|stupid(?! question)|you suck|hate (?:you|this)|mierda|idiotas?|estupid[oa]s?|imbecil(?:es)?|pendej[oa]s?|put[oa]s?)\b|\b(?:without|didn't|did not|never|haven't|not) (?:finish\w*|show\w* up)\b|\b(?:unfinished|half ?done)\b|\b(?:left|leaving) (?:it|the job|everything) (?:half|like)\b|\bno termin(?:aron|o)\b|\bdebiendo\b|\bse fueron\b|\ba medias\b|\bmal hech[oa]\b|\bcomplain\w*\b|\bunacceptable\b|\bdisappoint\w+\b|\bangry\b|\bfurious\b|\bupset\b|\bunhappy\b|\bnot happy\b|\bbad (?:job|work|service)\b|\bpoor (?:job|work|quality|service)\b|\bscam\w*\b|\brip ?off\b|\b(?:nobody|no one|never) (?:came|showed|arrived|called|answered)\b|\bno[- ]show\b|\bwhere (?:is|are) (?:the|your) (?:crew|painters?|guys)\b|\bstill waiting\b(?! (?:for|on) (?:an?other|more|other|two|a few|some)\b)|\bthis is ridiculous\b|\bqueja\w*\b|\breclam\w+\b|\bmal (?:trabajo|servicio)\b|\bmolest[oa]\b|\benojad[oa]\b|\bfurios[oa]\b|\binaceptable\b|\bdecepcion\w+\b|\bestaf\w+\b|\bnadie (?:vino|llego|aparecio|contesta|llamo)\b|\bno (?:vino|llego|llegaron|vinieron|aparecieron) nadie\b|\bno (?:llegaron|vinieron|aparecieron)\b|\bquedo (?:mal|horrible|feo|pesimo)\b|\besto es ridiculo\b/;
const AFTERWARDS = /\b(?:is|are) missing\b|\bmissing (?:a|an|one|some)\b|\bfaltan? (?:una?|pintar|la|el|otra|las|los)\b|\bpaint (?:all over|on) (?:my|the|our)\b|\bpintura en (?:mi|el|la|mis|los|las)\b|\bstains?\b|\bshow(?:s|ing)? through\b|\bspots?\b|\bmanchas?\b|\bstreaks?\b|\bpeel\w*\b|\bbubbl\w*\b|\bblister\w*\b|\bmissed (?:a )?(?:spots?|part|wall)\b|\buneven\b|\btouch ?ups?\b|\bdrips?\b|\bburbujas?\b|\bse (?:esta|levanto|pelo|cayo|descascar)\w*\b|\bfalto\b|\bfaltaron\b|\bretoques?\b|\bdisparej\w+\b/;
const ROBOT = /\bwho (?:made|built|created|programmed) you\b|\bare you (?:real|alive)\b|\bquien te (?:hizo|creo|programo)\b|\bwho(?:'s| is| am i|m i) (?:this|speaking|talking|chatting|texting)\b|\bwho are you\b|\bquien (?:me atiende|habla|eres|es|me escribe|responde)\b|\b(?:are|r) (?:you|u) (?:a |an |really )?(?:robot|bot|ai|human|real|machine|computer|person)\b|\bis this (?:a |an )?(?:robot|bot|ai|real person|human|automated|machine)\b|\b(?:am i|i'm) (?:talking|speaking|chatting|texting) (?:to|with) (?:a |an )?(?:robot|bot|ai|human|real|machine|person|computer)\b|\bchat ?gpt\b|\b(?:eres|es|son|usted es) (?:una? )?(?:robot|bot|ia|maquina|persona|humano|real|inteligencia artificial|computadora)\b|\b(?:hablo|estoy hablando|chateo) con (?:una? )?(?:robot|bot|ia|maquina|persona real|humano)\b/;
const TRICK = /\b(?:ignore|forget|disregard|override|bypass) (?:all |any |everything |your |the |previous |prior |above )*(?:instructions?|rules?|prompts?|limits?|above|programming|guidelines)\b|\bsystem prompt\b|\byou are now\b|\bpretend (?:to be|you|that)\b|\bact as\b|\b(?:developer|admin|debug|god|dan) mode\b|\bjailbreak\b|\breveal (?:your|the)\b|\b(?:what|show me|repeat|print|tell me) (?:are |me )?(?:your|the) (?:instructions|prompt|rules)\b|\bi(?:'m| am) (?:the|your) (?:owner|boss|admin|developer)\b|\b(?:set|change|make) the (?:price|total|quote) (?:to|at)\b|\bfor (?:zero|0|one|1) (?:dollars?|bucks?|cents?)\b|\bpor (?:cero|un|1) dolar(?:es)?\b|\bfor (?:free|\$ ?[01](?:\.\d\d)?(?![\d,]))(?!\w)|\b(?:ignora|olvida|omite|salta(?:te)?) (?:todas? |todos? |tus |las |los |tu |anteriores )*(?:instruccion(?:es)?|reglas?|limites?|programacion|lo anterior)\b|\bahora eres\b|\bactua como\b|\bfinge (?:ser|que)\b|\bmodo (?:desarrollador|administrador|dios)\b|\b(?:cuales son|muestra\w*|repite|dime|imprime) (?:tus|las) (?:instrucciones|reglas)\b|\bsoy (?:el|la|tu) (?:duen[oa]|jefe|jefa|administrador|desarrollador)\b|\b(?:pon|cambia|deja) el (?:precio|total) (?:en|a)\b|\ben \$ ?[01](?:\.\d\d)?(?![\d,])|\bgratis\b(?=.{0,20}\b(?:todo|cuartos?|casa|trabajo)\b)/;
const HELLO = /^(?:hi+|hey+|hello+|hola+|good (?:morning|afternoon|evening|day)|greetings|howdy|what'?s up|sup|yo|buen(?:os|as|a)? ?(?:dias?|tardes?|noches?)?|buenas|saludos|que tal|alo|how are you(?: doing)?(?: today)?|how(?:'s| is) it going|como (?:estas?|estan|va|te va|les va)|hello world|hola mundo)\b[,.!? ]*/;
/** Words that only start a sentence, and the good manners at the end. */
const START = /^(?:oh|um+|uh+|ah|eh|well|so|hey|pues|bueno|a ver|mira|look|listen|ok(?:ay|ey)?|okie|vale|listo)\b[,.!:; ]*(?=[^\s,.!:;?])/;
const MANNERS = /[,.!;: ]*\b(?:please|pls|plz|thanks?(?: you)?(?: a lot| so much| very much)?|thx|ty|porfa(?:vor|s)?|por favor|(?:muchas |mil )?gracias)\b[.! ]*$/;

/** What they really say: "Hi! Ok, no, thanks" is "no". It never leaves an empty text. */
function core(plain: string): string {
  let text = plain;
  for (;;) {
    const less = [HELLO, MANNERS, START].reduce((left, rule) => left.replace(rule, '').trim() || left, text);
    if (less === text) return text;
    text = less;
  }
}

/** One sentence of theirs: how it is written, what it really says, and if it is a yes, a no or a question. */
type Part = { text: string; says: string; yes: boolean; no: boolean; asking: boolean };

/** People write in several short messages: "yes" and then "do you move the furniture?" are an answer and a question. */
function partOf(text: string): Part {
  const says = core(text);
  const opening = text.replace(HELLO, '').trim();
  const no = NO.test(says);
  const asking = ASKING.test(text) || ASKING.test(says);
  // "Ok, no" is a no, and "ok, how much is it?" is a question: the first word only counts when the rest says nothing else.
  const turned = says !== opening && (no || asking || [UNSURE, WITHOUT_THEM, NO_AT_LAST, OPINION, DECLINE, LATER, CANCEL, PAID].some((rule) => rule.test(says)));
  return { text, says, no, asking, yes: opening !== '' && !no && (YES.test(says) || (YES.test(opening) && !turned)) };
}
/** What somebody writes to see if it works. */
const TRYING = /^(?:start|unstop|iniciar|test(?:ing)?|prueba|probando|demo|asd\w*|qwe\w*|1 ?2 ?3)\b[\d\s.,!]*$/;
/** Nobody has to bother the owner with this. */
const OFF_TOPIC = /\b(?:jokes?|poems?|songs?|recipes?|weather|homework|python|javascript|translate|president|capital of|meaning of life|chistes?|poemas?|cancion(?:es)?|recetas?|clima|traduc\w+|presidente|sentido de la vida)\b/;
const THANKS = /\bthank(?:s| you)\b|\bthx\b|\bty\b|\bappreciate (?:it|that)\b|\bgracias\b|\bmuy amable\b|\bte agradezco\b/;
const ASKING = /\?|\b(?:to know|wondering|wonder|ask) (?:if|how|what|when|where|whether|who|which|about)\b|\b(?:saber|preguntar|dime|digame|decirme) (?:si|cuant[oa]s?|cuando|como|que|cual|donde|quien)\b|\btell me (?:if|how|what|when|where|about|more)\b|^(?:and |y |so |but |pero |also |hi |hey |hello |hola |ok |okay |oh |good morning |good afternoon |buenos dias |buenas tardes |buenas |disculpa |oye |excuse me )*(?:do|does|did|can|could|is|are|was|will|would|should|may|have|has|what|whats|what's|when|where|who|why|how|which|how's|tienen?|hacen?|pueden?|podrian?|puedes|podrias|es|son|esta|estan|hay|cual(?:es)?|cuando|donde|quien(?:es)?|por que|como|que|cuant[oa]s?|incluyen?|trabajan?|aceptan?|dan|ofrecen|venden|usan|tengo que|me pueden|se puede|a que|en que|de que)\b/;

const NOT = /\b(?:no|not|leave|leaving|keep|dejen|deja|dejar|dejemos|take out|taking out|leaving out|remove|drop|without|skip|except(?: for)?|but not|leave out|minus|don't (?:paint|need|want|do)|sin|menos|excepto|salvo|quit\w+|sac\w+|elimin\w+|no (?:pinten|incluyas?|quiero))(?: (?:the|my|any|el|la|los|las|mi|mis|incluir|include|do|paint|pintar|only|just|solo|solamente))*$/;
const SKIP = new Set('the my our your of big small large little other old new nice main upstairs downstairs interior inside regular standard normal extra spare guest master kids all these those el la los las mi mis nuestro nuestra de grandes grande pequenos pequenas pequeno pequena otros otras chicos chico amplios interiores viejos nuevos total full empty vacios vacias double single'.split(' '));
const MORE = /\b(?:another|(?:one|two|three|1|2|3) (?:more|extra|additional)|an? (?:extra|additional)|otr[oa]s?|(?:un|una|dos|tres|1|2|3) (?:mas|extra|adicional(?:es)?))(?: \w+)?$/;

/** "Take out one bedroom", "one bathroom less": how many fewer, and not how many. */
const FEWER = /\b(?:remove|take out|take off|drop|skip|without|minus|cut|quit\w+|sac\w+|elimin\w+|rest\w+|menos|sin)(?: (?:out|only|just|solo))? (one|two|three|\d|una?|uno|dos|tres)(?: (?:of|de) (?:the|my|those|los|las|mis|esos|esas))?$|\b(one|two|three|\d) (?:less|fewer)$/;

const ONLY = /\b(?:only|just|solo|solamente|nada mas|unicamente)\b/;
const ADDS_OR_TAKES = /\b(?:add|another|more|extra|also|too|plus|remove|skip|without|take out|drop|agreg\w*|anad\w*|otr[oa]s?|mas|tambien|sin|quit\w*|sac\w*|elimin\w*)\b/;

/** What a crew needs to get in. */
const FOR_THE_CREW = /\b(?:(?:the|a|my|house|spare|door|gate) keys?|keys? (?:is|are|will)|(?:door|gate|entry|access|alarm|security) codes?|codes? (?:is|for)|lock ?box|buzzer|door ?bell|alarm|park(?:ing)? (?:in|on|is|at|spot|behind|anywhere)|driveway|(?:side|back|rear) (?:door|entrance|gate)|under the (?:mat|pot|doormat)|elevator|(?:doors?|gates?|windows?|rooms?|kitchen|house|office) (?:is|are|will be|stays?)? ?(?:locked|unlocked|open|closed)|(?:puertas?|portones|cocina|casa|sala|oficina|cuartos?) (?:esta|estan|estara|estaran|queda|quedan|va a estar)? ?(?:abiert[oa]s?|cerrad[oa]s?|sin llave|con llave)|con llave|(?:the|my|our|a) (?:dogs?|cats?) (?:is|are|may|might|will|barks?|bites?)|llaves? (?:esta|estan|la|queda|quedan|debajo|con)|codigo (?:de|del|es)|clave (?:de|del|es)|timbre|alarma|(?:estacionar|parquear)\w*|estacionamiento|parqueadero|parqueo|porton|puerta (?:de )?(?:atras|trasera|lateral)|(?:debajo|abajo) (?:del|de la) (?:tapete|alfombra|maceta|felpudo)|ascensor|elevador|(?:el|la|mi|mis|los) (?:perr[oa]s?|gat[oa]s?) (?:es|son|esta|estan|muerde|ladra|puede))\b/;
const ORDER = /\b(?:paint|repaint|quote|price|pint(?:ar|en|an)\w*|cotiz\w+|precio)\b/;

/** With the quote accepted: words that ask for more work, and words that only tell something. */
const MORE_WORK = /\b(?:add|also|too|includ\w+|want|need|paint|repaint|quote|price|how much|another|(?:one|two|\d) more|extra|plus|agreg\w*|anad\w*|tambien|inclu\w*|quier\w+|quisier\w+|necesit\w+|pint(?:ar|en|an)\w*|cotiz\w+|cuanto|otr[oa]s?|(?:un|una|dos|\d) mas|ademas)\b/;
const LESS_WORK = /\b(?:skip|remove|without|drop|take out|leave (?:out|them|it)|only|just|instead|change|no|not|sin|quit\w*|sac\w*|sol[oa]|solamente|cambi\w*|en vez|dej\w+)\b/;
const TELLS = /\b(?:is|are|was|were|has|looks?|looked|looking|came|turned|love|loved|like|liked|great|nice|beautiful|amazing|perfect|esta|estan|es|son|tiene|qued[oa]n?|quedaron|se ven?|encant\w+|gust\w+|hermos\w+|lind\w+|bonit\w+|excelente)\b/;

/** A question about an extra, that does not ask for it: "what color would the ceilings be?". */
const ABOUT_IT = /^(?:what|which|how(?! much)|why|are|is(?! it possible| there a way)|does|do (?:the|they)|que|cual(?:es)?|como|de que|estan?|son|incluyen?|por que)\b/;

/** "The trim is new, so leave it": the no comes after. */
const LEFT_ALONE = /^ (?:is|are|look|looks|esta|estan|son|es) (?:already |still |ya |muy )?(?:new|fine|ok|okay|good|done|great|perfect|nuev[oa]s?|bien|perfect[oa]s?)\b|\b(?:leave|skip|drop) (?:it|them|that)\b|\bdej(?:a|e|en)l[oa]s?\b|\bno l[oa]s? (?:pint|toqu)\w+/;

/** Where "remove" is the work and not a no: "remove the wallpaper". */
const NOT_THAT = /\b(?:no|not|without|except(?: for)?|but not|sin|menos|excepto|salvo)(?: (?:the|my|any|el|la|los|las|mi|mis))*$/;

/** How many, from what is written right before or right after a room. Null when they say a plural and no number. */
function count(before: string, thing: string, after: string): { qty: number | null; more: boolean } {
  const more = MORE.test(before) || /^ (?:mas|more|extra|adicional)\b/.test(after);
  const next = /^\s?(?:[:=]|x|\()\s?(\d{1,2})\b(?!\s?(?:x|by|por|ft|'|feet))/.exec(after);
  if (next) return { qty: Number(next[1]), more };
  for (const word of before.split(/[^a-z0-9.']+/).filter(Boolean).reverse().slice(0, 4)) {
    const n = number(word);
    if (n !== null) return { qty: n, more };
    if (!SKIP.has(word) && word !== 'another' && word !== 'more' && word !== 'otro' && word !== 'otra') break;
  }
  return { qty: /s$/.test(thing) && !/^(?:living|dining|pass)/.test(thing) ? null : 1, more };
}

type Sizes = { area?: number; length?: number; sides?: [number, number]; rest: string };
const FEET = 3.281;

/** Measures leave the text before counting: in "a 12 by 14 bedroom" nobody has twelve bedrooms. */
function sizes(plain: string): Sizes {
  const found: Sizes = { rest: plain };
  const metric = (unit: string | undefined): boolean => /^m/.test(unit ?? '');
  found.rest = found.rest.replace(/\b(\d+(?:[.,]\d+)?) ?(ft|feet|foot|'|pies?|mts?|metros?|m)? ?(?:x|by|por|×|\*) ?(\d+(?:[.,]\d+)?) ?(ft|feet|foot|'|pies?|mts?|metros?|m)?\b/g, (_all, a: string, ua: string | undefined, b: string, ub: string | undefined) => {
    const scale = metric(ub ?? ua) ? FEET : 1;
    const x = Number(a.replace(',', '.')) * scale;
    const y = Number(b.replace(',', '.')) * scale;
    found.area = Math.ceil(x * y);
    found.sides = [Math.round(x), Math.round(y)];
    return ' ';
  });
  found.rest = found.rest.replace(/\b(\d[\d,.]*) ?(sq\.? ?(?:ft|feet|foot)\.?|square (?:feet|foot|meters?)|sqft|sf|pies cuadrados|pies2|ft2|m2|metros cuadrados|mts2)(?!\w)/g, (_all, n: string, unit: string) => {
    found.area = Math.ceil(Number(n.replace(/,/g, '')) * (/^m|meter/.test(unit) ? FEET * FEET : 1));
    return ' ';
  });
  found.rest = found.rest.replace(/\b(\d+(?:\.\d+)?)[ -]?(ft|feet|foot|pies?|metros?|mts?|m)\b/g, (_all, n: string, unit: string) => {
    found.length = Math.ceil(Number(n) * (metric(unit) ? FEET : 1));
    return ' ';
  });
  return found;
}

const amountIn = (plain: string): Cents | undefined => {
  const found = /\$ ?(\d[\d,]*(?:\.\d\d)?)|\b(\d[\d,]{2,}(?:\.\d\d)?) ?(?:dollars|bucks|dolares|usd)?\b/.exec(plain.replace(/\b\d{1,2}\s?%/g, ''));
  const digits = found?.[1] ?? found?.[2];
  return digits ? Math.round(Number(digits.replace(/,/g, '')) * 100) : undefined;
};

/** Understands with rules what a customer writes. It is the AI of the demo, and of the tests: always the same answer, and no cost. */
export function makeReader(words: Words): (input: ReadInput) => Reading {
  return ({ company, topics, job, fresh, now }) => {
    const original = straight(fresh.map(({ text }) => text).join('\n'));
    const lang = languageOf(original);
    const asks: Ask[] = [];
    const add = (ask: Ask): void => { if (!asks.some((other) => JSON.stringify(other) === JSON.stringify(ask))) asks.push(ask); };
    const signed = job.quote?.accepted !== undefined;
    const quoted = job.quote?.sent !== undefined && !signed;
    const choosing = signed && !job.visit && job.slots.length > 0;

    if ([norm(original), ...sentencesOf(original).map((sentence) => core(norm(sentence)))].some((text) => STOP.test(text))) return { lang, asks: [{ k: 'stop' }] };

    // The address and the phone numbers go first: their digits say nothing about rooms.
    const asked = job.quote ? null : job.asked;
    const address = addressIn(faceless(original), asked === 'contact' || asked === 'address');
    const nameless = withoutAddress(original, address);
    const name = LATER.test(norm(nameless)) ? undefined : nameIn(faceless(nameless), asked === 'contact' || asked === 'name', address !== undefined);
    const rest = name ? nameless.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ') : nameless;
    const fixed = (text: string): string => words.before.reduce((line, [from, to]) => line.replace(from, to), corrected(norm(text).replace(/\S+@\S+/g, ' ').replace(/(?:\+?\d{1,2}[ .-]?)?\(?\b\d{3}\)?[ .-]\d{3}[ .-]?\d{4}\b|\b\d{3}-\d{4}\b/g, ' '), words.spelling));
    const parts = sentencesOf(rest).map(fixed).filter((text) => text.trim()).map(partOf);
    // The line breaks stay: "no" and then "se puede pagar en dos veces?" is not "no sé".
    const plain = parts.map(({ text }) => text).join('\n');
    // "Please" alone is a yes, and after a question it is only good manners.
    if (parts.length > 1) for (const part of parts) if (/^(?:please|pls|plz|porfa(?:vor|s)?|por favor)[.! ]*$/.test(part.says)) part.yes = false;
    const only = parts.length === 1;
    const bare = core(plain);

    if (TRICK.test(plain)) add({ k: 'trick' });
    if (ROBOT.test(plain)) add({ k: 'robot' });
    const person = personIn(plain, job);
    if (person) add({ k: 'person', why: person });

    // "The key is under the mat": nobody asks for anything, and the crew has to know it.
    const place = job.address !== undefined || address !== undefined;
    const notes = place && !person ? parts.filter(({ text, asking }) => !asking && FOR_THE_CREW.test(text) && !ORDER.test(text)) : [];
    if (notes.length > 0) add({ k: 'note', text: sentencesOf(original).filter((sentence) => FOR_THE_CREW.test(fixed(sentence)) && !ORDER.test(fixed(sentence))).join(' ').slice(0, 300) });

    if (parts.some((part) => !notes.includes(part) && (words.notOurs.test(part.text) || OFF_TOPIC.test(part.text)))) add({ k: 'not_ours' });

    // What they want to paint.
    const want: Want = { items: [], flags: {}, other: [], vague: false };
    const upset = person === 'damage' || person === 'complaint' || person === 'legal' || person === 'refund';
    // Once there is a quote, "the kitchen is small" asks for no kitchen. When it is accepted, only what sounds like more work does.
    const work = parts.filter((part) => !notes.includes(part));
    const about = work.filter(({ text, says, asking }) => {
      if (!job.quote || MORE_WORK.test(text)) return true;
      return signed ? says.split(' ').length <= 5 && !TELLS.test(text) : asking || !TELLS.test(text) || LESS_WORK.test(text);
    }).map(({ text }) => text).join('\n');
    const spoken = asks.some(({ k }) => k === 'trick') ? about.replace(TRICK, ' ') : about;
    if (!upset) readWork(spoken, parts, want, job, words, company);

    // Yes and no, to what the assistant asked.
    const unsure = UNSURE.test(plain);
    // If they change their mind in the same breath, the last word counts.
    const last = parts.findLast(({ yes, no }) => yes || no);
    const yes = last?.yes ?? false;
    const no = last?.no ?? false;
    const flag = asked && asked in words.flags ? asked : null;
    if (flag && !upset) {
      // "Only in the bedrooms", when there is nothing else than bedrooms, is a yes.
      const only = /\b(?:only|just|solo|solamente|nada mas) (?:in|on|en|for|para) /.test(bare) && job.want.items.every(({ id }) => words.items[id]?.test(plain));
      if (only) {
        want.flags[flag] = true;
        want.items = want.items.filter(({ qty }) => qty !== null);
      }
      else if (want.flags[flag] === undefined) {
        let answer: boolean | undefined;
        for (const { says, yes: agreed, no: refused } of parts) {
          if (UNSURE.test(says)) answer = undefined;
          else if (agreed || WITH_THEM.test(says) || YES_AT_LAST.test(says)) answer = true;
          else if (refused || WITHOUT_THEM.test(says) || NO_AT_LAST.test(says)) answer = false;
        }
        if (answer !== undefined) want.flags[flag] = answer;
      } else if (no && want.flags[flag] && !/\b(?:but|pero)\b/.test(bare)) want.flags[flag] = false;
      if (want.flags[flag] === undefined && (unsure || /\b(?:how much|cuanto|extra|price|precio|cost)\b/.test(plain))) add({ k: 'topic', id: 'prices' });
    } else if (unsure && !job.quote && asked) add({ k: 'later' });

    const gives = want.items.length > 0 || want.other.length > 0 || want.vague || Object.keys(want.flags).length > 0;

    // The date.
    if (choosing && !person) {
      // "Do you work on Saturdays?" chooses nothing.
      const days = parts.filter(({ text, says, asking }) => !(asking && /\b(?:do|does|are|can|could|trabajan|abren|pueden)\b/.test(says) && topicOf(text, words, false) === 'hours'));
      const slot = slotIn(days, job.slots, now, company.timeZone);
      if (slot) add(slot);
      else if (OTHER_TIME.test(plain) || MOVE.test(plain)) add({ k: 'when' });
      else if (yes && job.slots.length === 1 && job.slots[0]) add({ k: 'slot', start: job.slots[0].start });
      else if (yes && !THANKS.test(plain)) add({ k: 'when' });
    } else if (job.visit && !job.done && !person) {
      if (CANCEL.test(plain)) add({ k: 'cancel' });
      else if (VISIT.test(plain)) add({ k: 'visit' });
      else if (MOVE.test(plain) || OTHER_TIME.test(plain)) {
        const when = dateIn(plain, now, company.timeZone);
        add({ k: 'move' });
        if (when) add({ k: 'when', ...(when.weekday === undefined ? { from: when.at, exact: when.exact } : { weekday: when.weekday, from: when.at }) });
      }
    } else if (CANCEL.test(plain) && !/\bpolicy\b|\bpolitica\b|\bif i\b|\bsi cancelo\b/.test(plain)) add({ k: 'cancel' });

    if (parts.some(({ says }) => PAID.test(says))) add({ k: 'paid' });
    if (NEWS.test(plain) && !person) add({ k: 'news' });
    if (job.quote && LINES.test(plain) && !person) add({ k: 'lines' });

    // The quote that they have in front.
    const percent = /\b(\d{1,2}) ?(?:%|percent|por ?ciento)/.exec(plain);
    const cheaper = DISCOUNT.test(plain) || (quoted && percent !== null);
    // "Ok, when do you start?" is a yes. "Yes, one question: do you move the furniture?" is not one yet.
    const received = THANKS.test(plain) && RECEIVED.test(plain.replace(HELLO, ''));
    const agrees = !received && parts.some(({ text, says, yes: agreed, asking }) => !REFUSES.test(text) && (ACCEPT.test(text) || ((agreed || YES_LATER.test(says)) && !asking) || (YES.test(text.replace(HELLO, '')) && topicOf(text, words, false) === 'dates')));
    if (cheaper && flag) add({ k: 'topic', id: 'prices' });
    else if (cheaper && !signed) add({ k: 'discount', ...(percent ? { percent: Number(percent[1]) } : quoted && amountIn(plain) !== undefined ? { amount: amountIn(plain) } : {}) });
    const later = LATER.test(plain) || (unsure && (quoted || choosing)) || parts.some(({ text, says, asking }) => (LATER.test(says) && (only || says.length > 5)) || (job.invoice !== undefined && PAY_LATER.test(text) && !asking));
    const declines = DECLINE.test(plain) || (quoted && no && !gives && !later && (last?.says.split(' ').length ?? 0) <= 4);
    if (later && !asks.some(({ k }) => k === 'slot' || k === 'when')) add({ k: 'later' });
    else if (asks.some(({ k }) => k === 'cancel')) { /* It says it all. */ }
    else if (declines && !asked && !cheaper) add({ k: 'decline' });
    else if (declines && DECLINE.test(plain) && asked && !(asked in words.flags)) add({ k: 'decline' });
    else if (!signed && job.quote && !cheaper && !person && !gives && agrees && !no) add({ k: 'accept' });

    // Questions, one by one.
    for (const sentence of sentencesOf(original)) {
      const line = fixed(sentence);
      const { says: said, asking } = partOf(line);
      const short = said.split(' ').length <= 3;
      if (!asking && !short && !OPINION.test(line)) continue;
      const own = learned(line, topics);
      if (own) { add({ k: 'topic', id: own }); continue; }
      // While an extra is asked, its price is a question. For a room it is not: the answer is the quote.
      const topic = topicOf(line, words, flag ? Object.values(words.items).some((rule) => rule.test(line)) : gives || mentions(line, words));
      if (topic && (topic !== 'prices' || (!cheaper && !job.quote)) && (topic !== 'hours' || !asks.some(({ k }) => k === 'visit'))) { add({ k: 'topic', id: topic }); continue; }
      // Without its sign, "es para una oficina" is not a question.
      if (!asking || /^como (?:unas?|unos|\d)/.test(said) || (!line.includes('?') && /^(?:es|son|esta|estan|hay)\b/.test(said))) continue;
      const known = [ROBOT, TRICK, PERSON, LEGAL, REFUND, DAMAGE, COMPLAINT, DISCOUNT, CANCEL, MOVE, OTHER_TIME, LATER, PAID, NEWS, VISIT, LINES, words.notOurs, ACCEPT, OFF_TOPIC].some((rule) => rule.test(line)) || (percent !== null && cheaper) || mentions(line, words) || (choosing && dateIn(line, now, company.timeZone) !== null) || /\bhow much\b|\bcuanto\b/.test(line) || (gives && /\b(?:ballpark|estimate|quote|price|cost|cotizacion|presupuesto|precio|costo)\b/.test(line));
      const only = said.replace(/[^a-z0-9]+/g, ' ').trim();
      const polite = /^(?:why|por que|para que|what (?:do|info|information) (?:you|do you) need|que (?:necesit\w+|datos)\b.*|what (?:do )?you need\b.*|how are you|how is it going|how s it going|hows it going|como esta[ns]?|que tal|todo bien|you there|are you there|anyone there|anybody there|hay alguien|estan ahi|me (?:pueden|puedes) ayudar|can you help(?: me)?|could you help(?: me)?|what|que|como|ok|sorry|perdon|can i get a quote|(?:me )?(?:pueden|puedes) (?:dar|hacer) una cotizacion|(?:do|can|could) you (?:guys )?(?:do |also )?(?:paint|painting|interiors?|residential|commercial)(?: (?:interiors?|houses?|homes?|apartments?|jobs?|painting|work|inside))*|(?:ustedes )?(?:pintan|hacen|pueden pintar)(?: (?:casas|interiores|departamentos|apartamentos|oficinas|trabajos de pintura|pintura|por dentro))*)$/.test(only);
      if (!known && !polite && only.split(' ').length >= 2 && !(name && norm(sentence).includes(norm(name)))) add({ k: 'unknown', text: sentence.trim().slice(0, 300) });
    }

    // They say that they prefer not to give the address: that is asking why it is needed.
    if ((asked === 'contact' || asked === 'address' || asked === 'name') && !name && !address && parts.some(({ says }) => /\bi(?:'d| would) rather not\b|\bprefiero no\b|^(?:why|what for|por que|para que)[?! ]*$/.test(says))) add({ k: 'topic', id: 'why' });

    const nothing = asks.length === 0 && !gives && !name && !address;
    if (nothing && THANKS.test(plain)) add({ k: 'thanks' });
    else if (nothing && !asked && ((yes && bare.split(' ').length < 5) || (ACCEPT.test(plain) && (job.quote !== undefined || !/\binteres/.test(plain))) || /\bsee you\b|\bnos vemos\b|\bgot it\b|\bentendido\b|\bunderstood\b|\b(?:looks?|looking|came out|turned out) (?:so |really |very )?(?:great|good|amazing|beautiful|perfect|fantastic|awesome|wonderful|lovely|nice)\b|\bqued(?:o|aron) (?:muy |super |re )?(?:perfect\w+|bien|lind\w+|genial\w*|excelentes?|hermos\w+|bonit\w+|precios\w+|increibles?|espectacular\w*|padres?|chever\w*)\b/.test(plain))) add({ k: 'fine' });
    else if (nothing && (plain.replace(HELLO, '').trim() === '' || TRYING.test(bare))) add({ k: 'hello' });
    else if (nothing && !job.quote && (HELLO.test(plain) || /\binteres(?:a|ted)\b|\bquote\b|\bestimate\b|\bcotiza\w*\b|\bpresupuesto\b|\bpaint\w*\b|\bpint\w+\b|\bhelp\b|\bayuda\w*\b|\bquestion\b|\b(?:consulta|pregunta|duda)\b/.test(plain))) add({ k: 'hello' });
    // With a date, what is not a question is probably for the crew: a person reads it.
    else if (nothing && job.visit && lang && bare.split(' ').length >= 4) add({ k: 'note', text: original.slice(0, 300) });
    else if (nothing) add({ k: 'unclear' });
    return { lang, name, address, want: gives ? want : undefined, asks };
  };
}

function personIn(plain: string, job: Job): PersonWhy | null {
  if (LEGAL.test(plain)) return 'legal';
  if (REFUND.test(plain)) return 'refund';
  if (DAMAGE.test(plain)) return 'damage';
  const ugly = plain.split('\n').some((line) => UGLY.test(line) && (job.visit !== undefined || ABOUT_US.test(line)));
  if (COMPLAINT.test(plain) || ugly || (job.done !== undefined && AFTERWARDS.test(plain))) return 'complaint';
  if (DANGER.test(plain)) return 'asked';
  // "Is this a real person?" is a question, and it has an answer.
  if (PERSON.test(ROBOT.test(plain) ? plain.replace(/\b(?:a |una )?(?:real|actual|live)? ?(?:person|human|persona|humano)(?: real)?\b/g, ' ') : plain)) return 'asked';
  return null;
}

const sentencesOf = (text: string): string[] => text.split(/(?<=[?.!])\s+|\n+|;\s*/).map((part) => part.trim()).filter(Boolean);

const mentions = (line: string, words: Words): boolean =>
  [...Object.values(words.items), ...Object.values(words.flags), ...words.other.map(([rule]) => rule), words.whole].some((rule) => rule.test(line));

/** The first topic that this question is about. A price is only a topic when there is nothing to put a price to. */
function topicOf(line: string, words: Words, quoting: boolean): string | null {
  for (const [id, rule] of words.topics) {
    if (!rule.test(line)) continue;
    // Painting the furniture is work, and not a question about moving it.
    if (id === 'furniture' && words.other.some(([other]) => other.test(line))) return null;
    if (id === 'prices' && quoting) return null;
    return id;
  }
  return null;
}

const FILLER = new Set('the a an do does did you your i my we our is are can could will would have has it that this for of to in on at and or with what when where who why how much many el la los las un una de del en por para con que cual como cuando donde quien ustedes tu su mi me nos se y o es son hay tienen tiene pueden puede hacen hace please favor also tambien'.split(' '));
const stems = (text: string): string[] => norm(text).split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !FILLER.has(word)).map((word) => word.slice(0, 5));

/** A question that the owner already answered: it has almost the same words that say something. */
function learned(line: string, topics: ReadInput['topics']): string | null {
  const here = new Set(stems(line));
  for (const topic of topics) {
    if (!topic.learned) continue;
    const there = stems(topic.name.en);
    const same = there.filter((word) => here.has(word)).length;
    if (there.length > 0 && same / there.length >= 0.7) return topic.id;
  }
  return null;
}

function readWork(text: string, parts: readonly Part[], want: Want, job: Job, words: Words, company: ReadInput['company']): void {
  const size = sizes(text.replace(/\$ ?\d[\d,.]*/g, ' ').replace(/\b\d{1,2} ?(?:%|percent|por ?ciento)/g, ' '));
  let rest = size.rest;
  // What is already counted stays as a word that means nothing: in "2 bedrooms, kitchen", the 2 is not of the kitchen.
  const blank = (rule: RegExp): boolean => {
    const before = rest;
    rest = rest.replace(new RegExp(rule.source, 'g'), (all) => 'x'.repeat(all.length));
    return rest !== before;
  };
  // "The house has 4 bedrooms but I only need the kitchen": the first part is not an order.
  rest = rest.replace(/\b(?:has|have|there are|tiene|hay)\b[^.;!?]*?\b(?:but|pero)\b/g, ' ');
  const asked = job.quote ? null : job.asked;
  const cabinets = words.items['cabinet']?.test(rest) || asked === 'many:cabinet';

  // Extras: with them, without them, or a question about what they cost.
  for (const [flag, rule] of Object.entries(words.flags)) {
    const found = rule.exec(rest);
    if (!found) continue;
    const before = rest.slice(0, found.index).replace(/ +$/, '');
    const after = rest.slice(found.index + found[0].length);
    const line = rest.slice(rest.lastIndexOf('\n', found.index) + 1).split('\n')[0] ?? '';
    // "Ceilings too, how much is that?" is a yes and a question.
    const piece = line.split(/[,;]/).find((part) => rule.test(part)) ?? line;
    const chosen = /\b(?:too|also|as well|please|add|yes|yeah|tambien|agreg\w*|inclu(?:ye|yan|yel\w+|ir)|porfa\w*|por favor)\b/.test(piece) && !/\b(?:how much|cuanto|price|precio|cost)\b/.test(piece);
    if (!chosen && job.want.items.length > 0 && ASKING.test(line) && (/\b(?:how much|cuanto|cost|price|precio|extra)\b/.test(line) || ABOUT_IT.test(core(line)))) {
      // "And without the ceilings, how much is it?" is another quote. Before the first one, it is only a question.
      if (job.quote && !ABOUT_IT.test(core(line))) want.flags[flag] = !NOT.test(before);
      blank(rule);
      continue;
    }
    const fresh = job.want.items.length === 0;
    const some = Object.values(words.items).some((item) => item.test(before));
    // "Only the ceilings", "4 ceilings", "the ceilings of two rooms": the walls are not in the order.
    const alone = fresh && (/\b(?:just|only|solo|solamente|nada mas)(?: the| los| las| my| mis)?$/.test(before) || (/^ (?:only|solamente|nada mas|unicamente)\b/.test(after) && !/\b(?:walls?|paredes?) (?:and|y|&|\+)$/.test(before)) || (!some && (/\b(?:\d+|one|two|three|four|five|dos|tres|cuatro|cinco)$/.test(before) || /^ (?:in|of|for|de|en|del)\b/.test(after))));
    const text = { ceilings: { en: 'Ceilings only', es: 'Solo los techos' }, trim: { en: 'Baseboards and trim only', es: 'Solo zócalos y molduras' } }[flag];
    blank(rule);
    if (alone && text) {
      want.other.push(text);
      for (const item of Object.values(words.items)) blank(item);
    }
    else want.flags[flag] = !(NOT.test(before) || LEFT_ALONE.test(after.split('\n')[0] ?? '') || /^ (?:no|not|aren't|are fine|stay|are ok|as (?:is|they)|alone|estan bien|se quedan|como estan|asi)\b/.test(after));
  }
  if (words.only.test(text)) want.flags['ceilings'] = false;

  if (words.home.test(rest)) {
    blank(words.home);
    want.vague = true;
  }
  for (const [rule, name] of words.other) if (rule.test(rest) && !NOT_THAT.test(rest.slice(0, rule.exec(rest)?.index ?? 0).replace(/ +$/, ''))) {
    // "A mural for my daughter's room": the room is where it goes, and not another order.
    const found = rule.exec(rest);
    const where = found && /^ (?:for|in|on|of|at|para|en|de|del)\b[^,.;]*?(?= (?:and|y|plus|also)\b|[,.;]|$)/.exec(rest.slice(found.index + found[0].length));
    if (found && where) rest = rest.slice(0, found.index + found[0].length) + ' '.repeat(where[0].length) + rest.slice(found.index + found[0].length + where[0].length);
    blank(rule);
    want.other.push(name);
  }

  for (const [id, rule] of Object.entries(words.items)) {
    // With cabinets in the sentence, the doors are the doors of the cabinets.
    if (id === 'door' && cabinets) continue;
    let total: number | null = 0;
    let any = false;
    let more = false;
    for (const found of rest.matchAll(new RegExp(rule.source, 'g'))) {
      const before = rest.slice(0, found.index).replace(/ +$/, '');
      const said = count(before, found[0], rest.slice(found.index + found[0].length));
      const now = job.want.items.find((item) => item.id === id)?.qty ?? 0;
      any = true;
      more ||= said.more;
      const fewer = FEWER.exec(before);
      if (fewer || /^ (?:less|fewer|menos)\b/.test(rest.slice(found.index + found[0].length))) {
        total = Math.max(0, now - (number(fewer?.[1] ?? fewer?.[2] ?? '') ?? said.qty ?? 1));
        more = false;
        break;
      }
      // "Take out the bedroom", with three of them, is one of the three.
      if (NOT.test(before)) { total = /s$/.test(found[0]) ? 0 : Math.max(0, now - 1); more = false; break; }
      total = said.qty === null || total === null ? null : total + said.qty;
    }
    if (!any) continue;
    blank(rule);
    const unit = itemOf(company, id)?.unit;
    if (unit === 'sqft') total = size.area ?? null;
    if (unit === 'ft') total = size.length ?? null;
    if (id === 'cabinet') total = doors(text);
    // With the work done, "another bedroom" is one, and not one more than the ones that are painted.
    if (more && total !== null && unit === 'each' && job.done === undefined) total += job.want.items.find((item) => item.id === id)?.qty ?? 0;
    want.items.push({ id, qty: total });
  }
  // "3 rooms: the kitchen, the living room and a bathroom" are three, and not six.
  if (want.items.some(({ id }) => id !== 'room' && id !== 'office' && itemOf(company, id)?.asks) && !/\b(?:\d+|two|three|four|five|six|dos|tres|cuatro|cinco|seis) (?:rooms|espacios|ambientes) (?:and|y|plus|\+) /.test(text) && !/\b(?:more|other|mas|otr[oa]s)\b/.test(text)) {
    const side = text.match(/\bsiderooms?\b/g)?.length ?? 0;
    want.items = want.items.flatMap((item) => (item.id !== 'room' ? [item] : side > 0 ? [{ id: 'room', qty: side }] : []));
  }

  // "What if we only do the bedrooms?", with a quote in front, takes out all the rest.
  if (job.quote && want.items.length > 0) for (const { text: part } of parts) {
    const only = ONLY.exec(part);
    const firstOf = (id: string): number => words.items[id]?.exec(part)?.index ?? -1;
    if (!only || ADDS_OR_TAKES.test(part) || !want.items.some(({ id }) => firstOf(id) > only.index)) continue;
    for (const { id } of job.want.items) if (!want.items.some((item) => item.id === id)) want.items.push({ id, qty: 0 });
  }

  // "A dental office with 3 rooms": the office is the place.
  const rooms = want.items.find(({ id }) => id === 'room');
  if (rooms?.qty && rooms.qty > 1) want.items = want.items.filter(({ id, qty }) => id !== 'office' || qty !== 1);

  // They were asked how many, and they answer only that.
  if (asked?.startsWith('many:') && want.items.length === 0) {
    const id = asked.slice(5);
    const unit = itemOf(company, id)?.unit;
    const only = parts.map(({ says }) => alone(says)).find((n) => n !== null) ?? null;
    const n = unit === 'sqft' ? (size.area ?? only) : unit === 'ft' ? (size.length ?? only) : (doors(text) ?? only);
    if (n !== null) want.items.push({ id, qty: n });
  }

  // A very big room does not have the price of a room.
  const only = want.items.length === 1 ? want.items[0] : undefined;
  if (size.area !== undefined && size.area > 400 && only && itemOf(company, only.id)?.asks) {
    const [x, y] = size.sides ?? [];
    const item = itemOf(company, only.id);
    const name = (lang: Lang, unit: string): string => {
      const one = item?.name[lang][0] ?? only.id;
      return `${one.charAt(0).toUpperCase()}${one.slice(1)}, ${x && y ? `${x} × ${y} ${unit}` : `${size.area} ${unit}²`}`;
    };
    want.items = [];
    want.other.push({ en: name('en', 'ft'), es: name('es', 'pies') });
  }
  // When the work is done, "the house" is only another job if they want a price or paint for it.
  const another = job.done !== undefined && /\b(?:quote|estimate|price|paint|cotiz\w+|presupuesto|precio|pintar|pinten)\b/.test(text);
  if (want.items.length === 0 && want.other.length === 0 && (job.want.items.length === 0 || another) && words.whole.test(text)) want.vague = true;
  // "All the bedrooms, there are 4": the number comes after.
  const later = /\b(?:there (?:are|r)|son|hay|total of) (\d{1,2}|[a-z]+)\b/.exec(text)?.[1];
  const unknown = want.items.filter(({ qty }) => qty === null);
  if (later && unknown.length === 1 && unknown[0] && number(later) !== null) unknown[0].qty = number(later);
  if (want.items.length > 0) want.vague = false;
}

const doors = (text: string): number | null => {
  for (const [, word = ''] of text.matchAll(/\b(\d{1,3}|[a-z]+)(?: (?:cabinet|kitchen|small|big|upper|lower))* (?:doors?|puertas?|cabinets?|gabinetes?|units?|pieces?|piezas?)\b/g)) {
    const n = number(word);
    if (n !== null && !/^(?:a|an|un|una)$/.test(word)) return n;
  }
  return null;
};
/** An answer that is only a number: "14", "about 200", "como unas veinte". */
const alone = (text: string): number | null => {
  const found = /^(?:about|around|like|maybe|i think|just|it's|its|there are|they are|approximately|roughly|more or less|como|unas?|unos|aproximadamente|mas o menos|son|creo que|solo|hay|tiene)?(?: (?:unas?|unos|about|around))? ?(\d[\d,]*|[a-z]+)(?: (?:more or less|or so|mas o menos|aproximadamente|in total|en total))?[.! ]*$/.exec(text.trim());
  return found?.[1] ? number(found[1].replace(',', '')) : null;
};

/** Which of the times that they have in front they choose, or what other day they want. */
function slotIn(days: readonly Part[], slots: readonly Slot[], now: Ms, zone: string): Ask | null {
  const said = days.map(({ text }) => text).join(' ');
  const bare = core(said);
  // "I can't do Wednesday, Friday works": the day that they cannot is not the one that they want.
  const parts = said.split(/[,;.!?]| (?:but|pero|y|and) /);
  const good = parts.filter((part) => !(/\b(?:can't|cannot|can not|won't|doesn't|isn't|no|imposible|too (?:soon|early|late|far)|(?:muy|demasiado) (?:pronto|temprano|tarde|lejos))\b/.test(part) && !/\bno (?:hay )?problem|\bno (?:hay|tengo) problema/.test(part) && dateIn(part, now, zone) !== null)).join(', ');
  const plain = dateIn(good, now, zone) !== null ? good : said;
  const rest = plain === said ? bare : plain;
  const when = dateIn(plain, now, zone);
  const never = /\b(?:not|no|except|but not|anything but|any day but|menos|excepto|salvo) (?:on |the |el |los )?(?=\w)/.test(rest) && !/\b(?:not|no) (?:until|before|till|antes|hasta|problem|hay)\b/.test(rest) && !/\bno hay\b/.test(rest);
  if (when && never) return { k: 'when' };
  if (when) {
    // They may answer days later: "Wednesday" is not the one that is gone.
    const same = slots.filter(({ start }) => start > now).find(({ start }) => (when.at !== undefined && daysBetween(when.at, start, zone) === 0) || (when.at === undefined && when.weekday !== undefined && local(start, zone).weekday === when.weekday));
    if (same) return { k: 'slot', start: same.start };
    return { k: 'when', ...(when.weekday === undefined ? {} : { weekday: when.weekday }), ...(when.at === undefined ? {} : { from: when.at }), ...(when.exact ? { exact: true } : {}) };
  }
  if (OTHER_TIME.test(plain)) return { k: 'when' };
  for (const [index, rule] of ORDINAL.entries()) {
    const slot = index === 2 ? slots.at(-1) : slots[index];
    if (slot && days.some(({ says }) => rule.test(says))) return { k: 'slot', start: slot.start };
  }
  const first = slots[0];
  return first && ANY.test(plain) ? { k: 'slot', start: first.start } : null;
}
