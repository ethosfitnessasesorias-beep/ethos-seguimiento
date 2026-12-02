// ============================================================
//  Catálogo curado de ejercicios habituales
// ============================================================
// El catálogo de GIFs (ExerciseGymGifsDB) viene traducido a máquina y nombra
// los ejercicios de forma distinta a como se habla en un gimnasio ("Pushdown
// en polea" para la extensión de tríceps, "Split squat" para la búlgara…).
// Esta lista fija, para los ejercicios más habituales, el NOMBRE real, las
// formas alternativas de escribirlo y el GIF correcto ya elegido.
//
// Formato de cada fila:  [nombre, grupo, gif, ...alias]
//   gif = "carpeta/archivo" del catálogo, o null si el catálogo no lo tiene
//         (se muestra un placeholder y el entrenador puede asignar otro).
//
// Lo que no esté aquí se busca en el catálogo completo y la app pregunta.

export type SeedRow = [name: string, group: string, gif: string | null, ...aliases: string[]]

export const EXERCISE_SEED: SeedRow[] = [
  // ---------------- PECHO ----------------
  ['Press banca con barra', 'pecho', 'pectorals/barbell-bench-press', 'press banca', 'press de banca', 'press banca plano con barra', 'press plano con barra', 'bench press', 'press de pecho con barra'],
  ['Press banca con mancuernas', 'pecho', 'pectorals/dumbbell-bench-press', 'press plano con mancuernas', 'press banca plano con mancuernas', 'press de pecho con mancuernas', 'press mancuernas plano'],
  ['Press inclinado con barra', 'pecho', 'pectorals/barbell-incline-bench-press', 'press banca inclinado con barra', 'press superior con barra', 'press inclinado barra'],
  ['Press inclinado con mancuernas', 'pecho', 'pectorals/dumbbell-incline-bench-press', 'press banca inclinado con mancuernas', 'press superior con mancuernas', 'press inclinado mancuernas'],
  ['Press declinado con barra', 'pecho', 'pectorals/barbell-decline-bench-press', 'press banca declinado', 'press declinado'],
  ['Press banca en multipower', 'pecho', 'pectorals/smith-bench-press', 'press banca smith', 'press plano en multipower', 'press plano smith'],
  ['Press inclinado en multipower', 'pecho', 'pectorals/smith-incline-bench-press', 'press inclinado smith', 'press superior en multipower'],
  ['Press de pecho en máquina', 'pecho', 'pectorals/lever-chest-press', 'press en maquina', 'press pecho maquina', 'chest press', 'press convergente', 'press de pecho sentado en maquina'],
  ['Press inclinado en máquina', 'pecho', 'pectorals/lever-incline-chest-press', 'press superior en maquina', 'press inclinado maquina', 'press convergente inclinado'],
  ['Aperturas con mancuernas', 'pecho', 'pectorals/dumbbell-fly', 'aperturas planas con mancuernas', 'aperturas', 'aperturas en banco plano'],
  ['Aperturas inclinadas con mancuernas', 'pecho', 'pectorals/dumbbell-incline-fly', 'aperturas en banco inclinado', 'aperturas inclinado mancuernas'],
  ['Cruce de poleas', 'pecho', 'pectorals/cable-standing-fly', 'cruces en polea', 'cruce de poleas alto', 'aperturas en polea', 'aperturas en polea de pie', 'crossover', 'cruces de polea'],
  ['Cruce de poleas desde abajo', 'pecho', 'pectorals/cable-low-fly', 'cruce de poleas bajo', 'aperturas en polea baja', 'cruces polea baja', 'cruce de poleas ascendente'],
  ['Contractora de pecho', 'pecho', 'pectorals/lever-seated-fly', 'peck deck', 'pec deck', 'contractora', 'aperturas en maquina', 'mariposa'],
  ['Fondos en paralelas', 'pecho', 'pectorals/chest-dip', 'fondos', 'fondos de pecho', 'dips', 'fondos en paralelas para pecho'],
  ['Flexiones', 'pecho', 'pectorals/push-up', 'flexiones de brazos', 'flexiones de pecho', 'push ups', 'lagartijas'],
  ['Pullover con mancuerna', 'pecho', 'pectorals/dumbbell-straight-arm-pullover', 'pull over con mancuerna', 'pullover mancuerna'],

  // ---------------- ESPALDA ----------------
  ['Dominadas', 'espalda', 'lats/pull-up', 'dominadas pronas', 'dominada', 'pull ups', 'dominadas agarre prono'],
  ['Dominadas supinas', 'espalda', 'lats/chin-up', 'dominadas agarre supino', 'chin ups', 'dominadas de biceps'],
  ['Dominadas asistidas', 'espalda', 'lats/assisted-pull-up', 'dominadas en maquina', 'dominadas con ayuda', 'dominadas asistidas en maquina'],
  ['Dominadas lastradas', 'espalda', 'lats/weighted-pull-up', 'dominadas con peso', 'dominadas con lastre'],
  ['Jalón al pecho', 'espalda', 'lats/cable-pulldown', 'jalon al pecho en polea', 'jalon polea alta', 'jalon', 'jalon al pecho agarre ancho', 'jalon agarre prono', 'lat pulldown', 'polea al pecho'],
  ['Jalón al pecho agarre supino', 'espalda', 'lats/cable-underhand-pulldown', 'jalon supino', 'jalon agarre supino', 'jalon al pecho supino', 'jalon agarre invertido'],
  ['Jalón al pecho agarre neutro', 'espalda', 'lats/cable-lateral-pulldown-with-v-bar', 'jalon agarre estrecho', 'jalon neutro', 'jalon agarre neutro', 'jalon con triangulo', 'jalon agarre cerrado', 'jalon al pecho agarre estrecho'],
  ['Jalón unilateral en polea', 'espalda', 'lats/cable-one-arm-pulldown', 'jalon a una mano', 'jalon unilateral', 'jalon a un brazo'],
  ['Jalón al pecho en máquina', 'espalda', 'lats/lever-front-pulldown', 'jalon en maquina', 'jalon maquina'],
  ['Pullover en polea', 'espalda', 'lats/cable-straight-arm-pulldown', 'pull over en polea', 'pullover polea alta', 'jalon brazos rectos', 'pullover con cuerda', 'jalon con brazos rectos', 'pull over polea'],
  ['Remo con barra', 'espalda', 'upper-back/barbell-bent-over-row', 'remo inclinado con barra', 'remo barra', 'remo con barra prono', 'remo pendlay', 'bent over row'],
  ['Remo con barra agarre supino', 'espalda', 'upper-back/barbell-reverse-grip-bent-over-row', 'remo supino con barra', 'remo con barra supino', 'remo yates'],
  ['Remo con mancuerna', 'espalda', 'upper-back/dumbbell-one-arm-bent-over-row', 'remo con mancuerna a una mano', 'remo unilateral con mancuerna', 'remo mancuerna', 'remo a una mano', 'remo con mancuerna en banco'],
  ['Remo en polea baja', 'espalda', 'upper-back/cable-seated-row', 'remo gironda', 'remo sentado en polea', 'remo en polea', 'remo bajo', 'remo polea baja agarre estrecho', 'remo sentado'],
  ['Remo en polea baja agarre ancho', 'espalda', 'upper-back/cable-seated-wide-grip-row', 'remo gironda agarre ancho', 'remo sentado agarre ancho', 'remo en polea agarre ancho'],
  ['Remo en máquina', 'espalda', 'upper-back/lever-seated-row', 'remo sentado en maquina', 'remo maquina', 'remo convergente'],
  ['Remo en T', 'espalda', 'upper-back/lever-t-bar-row', 'remo en punta', 'remo t', 'remo barra t', 't bar row', 'remo landmine'],
  ['Remo alto en máquina', 'espalda', 'upper-back/lever-high-row', 'remo alto', 'high row'],
  ['Face pull', 'espalda', 'delts/cable-standing-rear-delt-row-with-rope', 'facepull', 'face pull en polea', 'face pull con cuerda', 'tiron a la cara', 'jalon a la cara'],
  ['Hiperextensiones', 'espalda', 'spine/hyperextension', 'hiperextensiones lumbares', 'extensiones lumbares', 'lumbares', 'hiperextension', 'extension lumbar en banco'],
  ['Encogimientos con mancuernas', 'trapecio', 'traps/dumbbell-shrug', 'encogimientos de hombros con mancuernas', 'encogimientos', 'shrugs', 'trapecio con mancuernas'],
  ['Encogimientos con barra', 'trapecio', 'traps/barbell-shrug', 'encogimientos de hombros con barra', 'trapecio con barra'],

  // ---------------- HOMBRO ----------------
  ['Press militar con barra', 'hombro', 'delts/barbell-standing-wide-military-press', 'press militar', 'press militar de pie', 'press de hombros con barra', 'press militar barra', 'ohp', 'overhead press'],
  ['Press militar sentado con barra', 'hombro', 'delts/barbell-seated-overhead-press', 'press militar sentado', 'press de hombros sentado con barra'],
  ['Press de hombros con mancuernas', 'hombro', 'delts/dumbbell-seated-shoulder-press', 'press militar con mancuernas', 'press hombro mancuernas', 'press de hombro con mancuernas sentado', 'press militar mancuernas', 'press hombros mancuernas'],
  ['Press de hombros en máquina', 'hombro', 'delts/lever-shoulder-press', 'press militar en maquina', 'press hombro maquina', 'press de hombro en maquina'],
  ['Press de hombros en multipower', 'hombro', 'delts/smith-shoulder-press', 'press militar en multipower', 'press militar smith', 'press hombro multipower'],
  ['Press Arnold', 'hombro', 'delts/dumbbell-arnold-press', 'arnold press', 'press arnold con mancuernas'],
  ['Elevaciones laterales con mancuernas', 'hombro', 'delts/dumbbell-lateral-raise', 'elevaciones laterales', 'laterales con mancuernas', 'laterales', 'vuelos laterales', 'elevacion lateral con mancuernas'],
  ['Elevaciones laterales en polea', 'hombro', 'delts/cable-one-arm-lateral-raise', 'laterales en polea', 'elevacion lateral en polea', 'elevaciones laterales en polea unilateral', 'laterales polea'],
  ['Elevaciones laterales en máquina', 'hombro', 'delts/lever-lateral-raise', 'laterales en maquina', 'elevacion lateral maquina'],
  ['Elevaciones frontales con mancuernas', 'hombro', 'delts/dumbbell-front-raise', 'elevaciones frontales', 'frontales con mancuernas', 'frontales', 'elevacion frontal'],
  ['Elevaciones frontales en polea', 'hombro', 'delts/cable-front-raise', 'frontales en polea', 'elevacion frontal en polea'],
  ['Pájaros con mancuernas', 'hombro', 'delts/dumbbell-rear-fly', 'pajaros', 'pajaro con mancuernas', 'aperturas posteriores', 'deltoides posterior con mancuernas', 'elevaciones posteriores', 'vuelos posteriores', 'posteriores con mancuernas'],
  ['Pájaros en máquina', 'hombro', 'delts/lever-seated-reverse-fly', 'contractora inversa', 'peck deck inverso', 'reverse fly en maquina', 'deltoides posterior en maquina', 'posterior en maquina', 'pajaros maquina'],
  ['Pájaros en polea', 'hombro', 'delts/cable-standing-cross-over-high-reverse-fly', 'posterior en polea', 'deltoides posterior en polea', 'cruce inverso de poleas', 'aperturas posteriores en polea'],
  ['Remo al mentón con barra', 'hombro', 'delts/barbell-upright-row', 'remo al menton', 'remo al cuello', 'remo vertical', 'upright row'],
  ['Remo al mentón en polea', 'hombro', 'delts/cable-upright-row', 'remo al menton polea', 'remo vertical en polea'],

  // ---------------- BÍCEPS ----------------
  ['Curl con barra', 'biceps', 'biceps/barbell-curl', 'curl de biceps con barra', 'curl barra', 'curl biceps barra', 'curl con barra recta'],
  ['Curl con barra Z', 'biceps', 'biceps/ez-barbell-curl', 'curl barra z', 'curl de biceps con barra z', 'curl con barra ez', 'curl barra ez'],
  ['Curl con mancuernas', 'biceps', 'biceps/dumbbell-biceps-curl', 'curl de biceps con mancuernas', 'curl mancuernas', 'curl biceps mancuernas', 'curl de biceps'],
  ['Curl alterno con mancuernas', 'biceps', 'biceps/dumbbell-alternate-biceps-curl', 'curl alterno', 'curl de biceps alterno', 'curl alternado con mancuernas', 'curl mancuernas alterno'],
  ['Curl martillo', 'biceps', 'biceps/dumbbell-hammer-curl', 'curl martillo con mancuernas', 'martillo', 'hammer curl', 'curl de martillo', 'curl neutro'],
  ['Curl martillo en polea', 'biceps', 'biceps/cable-hammer-curl-with-rope', 'curl martillo con cuerda', 'curl con cuerda en polea', 'martillo en polea'],
  ['Curl inclinado con mancuernas', 'biceps', 'biceps/dumbbell-incline-curl', 'curl en banco inclinado', 'curl inclinado', 'curl de biceps inclinado'],
  ['Curl predicador con barra', 'biceps', 'biceps/barbell-preacher-curl', 'curl scott', 'curl predicador', 'curl en banco scott', 'curl scott con barra', 'curl predicador barra z'],
  ['Curl predicador en máquina', 'biceps', 'biceps/lever-preacher-curl', 'curl scott en maquina', 'curl de biceps en maquina', 'curl maquina', 'curl en maquina'],
  ['Curl predicador con mancuerna', 'biceps', 'biceps/dumbbell-preacher-curl', 'curl scott con mancuerna', 'curl predicador unilateral'],
  ['Curl concentrado', 'biceps', 'biceps/dumbbell-concentration-curl', 'curl concentrado con mancuerna', 'curl de concentracion'],
  ['Curl en polea', 'biceps', 'biceps/cable-curl', 'curl de biceps en polea', 'curl polea baja', 'curl en polea baja', 'curl biceps polea'],
  ['Curl bayesian', 'biceps', 'biceps/cable-one-arm-curl', 'curl bayesiano', 'curl en polea a una mano', 'curl unilateral en polea', 'bayesian curl'],
  ['Curl spider', 'biceps', 'biceps/ez-barbell-spider-curl', 'curl araña', 'spider curl'],
  ['Curl invertido con barra', 'antebrazo', 'biceps/barbell-reverse-curl', 'curl inverso', 'curl prono con barra', 'curl invertido'],
  ['Curl de muñeca con barra', 'antebrazo', 'forearms/barbell-wrist-curl', 'curl de muñeca', 'curl de antebrazo', 'flexion de muñeca'],

  // ---------------- TRÍCEPS ----------------
  ['Extensión de tríceps en polea', 'triceps', 'triceps/cable-pushdown', 'extension de triceps en polea alta', 'triceps en polea', 'jalon de triceps', 'pushdown', 'extension triceps polea con barra', 'triceps polea', 'extensiones de triceps en polea'],
  ['Extensión de tríceps en polea con cuerda', 'triceps', 'triceps/cable-pushdown-with-rope-attachment', 'triceps con cuerda', 'extension de triceps con cuerda', 'triceps en polea con cuerda', 'jalon de triceps con cuerda', 'pushdown con cuerda'],
  ['Extensión de tríceps en polea unilateral', 'triceps', 'triceps/cable-one-arm-tricep-pushdown', 'triceps a una mano en polea', 'extension de triceps unilateral', 'triceps unilateral en polea'],
  ['Extensión de tríceps sobre la cabeza en polea', 'triceps', 'triceps/cable-overhead-triceps-extension-rope-attachment', 'extension de triceps trasnuca en polea', 'triceps trasnuca en polea', 'triceps sobre la cabeza con cuerda', 'extension overhead en polea', 'katana'],
  ['Extensión de tríceps con mancuerna', 'triceps', 'triceps/dumbbell-seated-triceps-extension', 'extension de triceps trasnuca con mancuerna', 'triceps trasnuca', 'copa de triceps', 'extension de triceps sobre la cabeza con mancuerna', 'triceps con mancuerna a dos manos'],
  ['Press francés', 'triceps', 'triceps/barbell-lying-triceps-extension-skull-crusher', 'press frances con barra', 'press frances con barra z', 'rompecraneos', 'skull crusher', 'skullcrusher', 'extension de triceps tumbado con barra'],
  ['Press francés con mancuernas', 'triceps', 'triceps/dumbbell-lying-triceps-extension', 'extension de triceps tumbado con mancuernas', 'rompecraneos con mancuernas'],
  ['Press banca agarre cerrado', 'triceps', 'triceps/barbell-close-grip-bench-press', 'press cerrado', 'press banca agarre estrecho', 'press agarre cerrado', 'press de triceps'],
  ['Fondos de tríceps', 'triceps', 'triceps/triceps-dip', 'fondos en paralelas para triceps', 'fondos triceps', 'dips de triceps'],
  ['Fondos en banco', 'triceps', 'triceps/bench-dip-on-floor', 'fondos entre bancos', 'fondos de triceps en banco', 'dips en banco'],
  ['Patada de tríceps', 'triceps', 'triceps/dumbbell-kickback', 'patada de triceps con mancuerna', 'kickback de triceps', 'patadas de triceps'],
  ['Patada de tríceps en polea', 'triceps', 'triceps/cable-kickback', 'kickback en polea', 'patada triceps polea'],

  // ---------------- CUÁDRICEPS ----------------
  ['Sentadilla con barra', 'cuadriceps', 'glutes/barbell-full-squat', 'sentadilla', 'sentadilla trasera', 'sentadilla libre', 'squat', 'back squat', 'sentadilla profunda', 'sentadilla barra alta', 'sentadillas'],
  ['Sentadilla frontal', 'cuadriceps', 'glutes/barbell-front-squat', 'sentadilla frontal con barra', 'front squat'],
  ['Sentadilla en multipower', 'cuadriceps', 'glutes/smith-squat', 'sentadilla smith', 'sentadilla en smith', 'sentadilla multipower'],
  ['Sentadilla goblet', 'cuadriceps', 'quads/dumbbell-goblet-squat', 'goblet squat', 'sentadilla goblet con mancuerna', 'sentadilla copa'],
  ['Sentadilla búlgara', 'cuadriceps', 'quads/dumbbell-single-leg-split-squat', 'bulgara', 'sentadilla bulgara con mancuernas', 'bulgaras', 'zancada bulgara', 'split squat bulgaro'],
  ['Sentadilla búlgara en multipower', 'cuadriceps', 'quads/smith-single-leg-split-squat', 'bulgara en multipower', 'bulgara smith'],
  ['Sentadilla hack', 'cuadriceps', 'glutes/sled-hack-squat', 'hack', 'hack squat', 'hacka', 'jaca', 'sentadilla en hack', 'maquina hack'],
  ['Sentadilla sissy', 'cuadriceps', 'quads/sissy-squat', 'sissy', 'sissy squat'],
  ['Prensa de piernas', 'cuadriceps', 'glutes/sled-45-leg-press', 'prensa', 'prensa inclinada', 'prensa 45', 'leg press', 'prensa de pierna'],
  ['Prensa horizontal', 'cuadriceps', 'quads/lever-alternate-leg-press', 'prensa en maquina', 'prensa sentado'],
  ['Prensa a una pierna', 'cuadriceps', 'glutes/sled-45-degrees-one-leg-press', 'prensa unilateral', 'prensa de una pierna'],
  ['Extensión de cuádriceps', 'cuadriceps', 'quads/lever-leg-extension', 'extensiones de cuadriceps', 'extension de piernas', 'extension de rodilla', 'maquina de cuadriceps', 'leg extension', 'extensiones de pierna', 'cuadriceps en maquina'],
  ['Zancadas con mancuernas', 'cuadriceps', 'glutes/dumbbell-lunge', 'zancadas', 'lunges', 'estocadas', 'desplantes', 'zancada con mancuernas'],
  ['Zancadas caminando', 'cuadriceps', 'glutes/walking-lunge', 'zancadas andando', 'lunge caminando', 'zancadas dinamicas'],
  ['Zancadas atrás con mancuernas', 'cuadriceps', 'glutes/dumbbell-rear-lunge', 'zancada inversa', 'zancadas hacia atras', 'zancada posterior', 'reverse lunge'],
  ['Zancadas con barra', 'cuadriceps', 'glutes/barbell-lunge', 'lunges con barra', 'estocadas con barra'],
  ['Subida al cajón', 'cuadriceps', 'glutes/dumbbell-step-up', 'step up', 'subidas al banco', 'step up con mancuernas', 'subida al banco'],

  // ---------------- FEMORAL / GLÚTEO ----------------
  ['Peso muerto', 'femoral', 'glutes/barbell-deadlift', 'peso muerto convencional', 'peso muerto con barra', 'deadlift'],
  ['Peso muerto rumano', 'femoral', 'glutes/barbell-romanian-deadlift', 'peso muerto rumano con barra', 'rumano', 'rdl', 'peso muerto piernas semirrigidas'],
  ['Peso muerto rumano con mancuernas', 'femoral', 'glutes/dumbbell-romanian-deadlift', 'rumano con mancuernas', 'peso muerto con mancuernas rumano', 'rdl con mancuernas'],
  ['Peso muerto sumo', 'femoral', 'glutes/barbell-sumo-deadlift', 'sumo', 'peso muerto sumo con barra'],
  ['Peso muerto piernas rígidas', 'femoral', 'hamstrings/barbell-straight-leg-deadlift', 'peso muerto piernas rectas', 'peso muerto rigido'],
  ['Peso muerto a una pierna', 'femoral', 'glutes/dumbbell-single-leg-deadlift', 'peso muerto unilateral', 'rumano a una pierna', 'peso muerto a una pierna con mancuerna'],
  ['Peso muerto con barra hexagonal', 'femoral', 'glutes/trap-bar-deadlift', 'peso muerto hexagonal', 'trap bar'],
  ['Curl femoral tumbado', 'femoral', 'hamstrings/lever-lying-leg-curl', 'femoral tumbado', 'curl de isquios tumbado', 'curl femoral acostado', 'femoral tumbado en maquina', 'isquios tumbado'],
  ['Curl femoral sentado', 'femoral', 'hamstrings/lever-seated-leg-curl', 'femoral sentado', 'curl de isquios sentado', 'femoral sentado en maquina', 'isquios sentado', 'curl femoral'],
  ['Curl nórdico', 'femoral', 'hamstrings/inverse-leg-curl-bench-support', 'nordicos', 'nordic curl', 'curl femoral nordico'],
  ['Buenos días', 'femoral', 'hamstrings/barbell-good-morning', 'good morning', 'buenos dias con barra', 'good mornings'],
  ['Hip thrust', 'gluteo', 'glutes/barbell-glute-bridge-two-legs-on-bench-male', 'hip thrust con barra', 'empuje de cadera', 'hip thrust en maquina', 'empuje de cadera con barra', 'hip thrust barra'],
  ['Puente de glúteo', 'gluteo', 'glutes/barbell-glute-bridge', 'puente de gluteos', 'glute bridge', 'puente de gluteo con barra', 'puente'],
  ['Patada de glúteo en polea', 'gluteo', null, 'patada de gluteo', 'kickback de gluteo', 'patada trasera en polea', 'patada de gluteo en maquina', 'coz de gluteo'],
  ['Pull through en polea', 'gluteo', 'glutes/cable-pull-through-with-rope', 'pull through', 'tiron entre piernas'],
  ['Abducción de cadera en máquina', 'gluteo', 'abductors/lever-seated-hip-abduction', 'abductores', 'abduccion en maquina', 'maquina de abductores', 'abductor', 'abduccion de cadera'],
  ['Aducción de cadera en máquina', 'gluteo', 'adductors/lever-seated-hip-adduction', 'aductores', 'aduccion en maquina', 'maquina de aductores', 'aductor', 'aduccion de cadera'],
  ['Hiperextensión inversa', 'gluteo', 'glutes/lever-reverse-hyperextension', 'reverse hyper', 'hiperextension invertida'],

  // ---------------- GEMELO ----------------
  ['Gemelo de pie en máquina', 'gemelo', 'calves/lever-standing-calf-raise', 'gemelo de pie', 'elevacion de talones de pie', 'gemelos de pie', 'gemelo en maquina', 'gemelos en maquina', 'elevaciones de gemelo', 'gemelos'],
  ['Gemelo sentado en máquina', 'gemelo', 'calves/lever-seated-calf-raise', 'gemelo sentado', 'soleo', 'soleo sentado', 'elevacion de talones sentado', 'gemelos sentado'],
  ['Gemelo en prensa', 'gemelo', 'calves/sled-calf-press-on-leg-press', 'gemelos en prensa', 'elevacion de talones en prensa', 'prensa de gemelo'],
  ['Gemelo con mancuerna', 'gemelo', 'calves/dumbbell-standing-calf-raise', 'elevacion de talones con mancuernas', 'gemelos con mancuernas', 'gemelo a una pierna'],

  // ---------------- ABDOMEN ----------------
  ['Plancha', 'abdomen', 'abs/weighted-front-plank', 'plancha frontal', 'plancha abdominal', 'plank', 'plancha isometrica'],
  ['Plancha lateral', 'abdomen', 'abs/bodyweight-incline-side-plank', 'plancha lateral isometrica', 'side plank', 'puente lateral'],
  ['Crunch abdominal', 'abdomen', 'abs/crunch-floor', 'crunch', 'encogimientos abdominales', 'abdominales', 'crunch en el suelo', 'abdominal'],
  ['Crunch en polea', 'abdomen', 'abs/cable-kneeling-crunch', 'crunch en polea alta', 'crunch de rodillas en polea', 'abdominales en polea', 'crunch polea'],
  ['Crunch en máquina', 'abdomen', null, 'abdominales en maquina', 'crunch maquina', 'maquina de abdominales'],
  ['Crunch inverso', 'abdomen', 'abs/reverse-crunch', 'crunch invertido', 'encogimiento inverso'],
  ['Elevación de piernas colgado', 'abdomen', 'abs/hanging-leg-raise', 'elevaciones de piernas colgado', 'elevacion de piernas en barra', 'elevaciones de piernas en barra', 'piernas colgado'],
  ['Elevación de rodillas colgado', 'abdomen', 'abs/assisted-hanging-knee-raise', 'elevaciones de rodillas colgado', 'rodillas al pecho colgado', 'elevacion de rodillas en paralelas'],
  ['Elevación de piernas tumbado', 'abdomen', 'abs/lying-leg-raise-flat-bench', 'elevaciones de piernas tumbado', 'elevacion de piernas en el suelo', 'elevaciones de piernas'],
  ['Rueda abdominal', 'abdomen', 'abs/wheel-rollerout', 'ab wheel', 'rueda', 'rollout', 'ab rollout'],
  ['Russian twist', 'abdomen', 'abs/russian-twist', 'giros rusos', 'giro ruso', 'twist ruso'],
  ['Press Pallof', 'abdomen', 'abs/band-horizontal-pallof-press', 'pallof', 'pallof press', 'press pallof en polea', 'antirrotacion'],
  ['Abdominales declinados', 'abdomen', 'abs/decline-sit-up', 'sit up declinado', 'abdominal declinado', 'sit ups'],

  // ---------------- CARDIO ----------------
  ['Burpees', 'cardio', 'cardio/burpee', 'burpee'],
  ['Escaladores', 'cardio', 'cardio/mountain-climber', 'mountain climbers', 'escalador', 'mountain climber'],
  ['Comba', 'cardio', 'cardio/jump-rope', 'saltar a la comba', 'saltos de comba', 'cuerda'],
]
