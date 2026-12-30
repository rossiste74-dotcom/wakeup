import pushupHighImg from '../../assets/exercises/ex_01_push_ups.jpg';
import crunchMidImg from '../../assets/exercises/ex_06_crunches.jpg';
import situpTopImg from '../../assets/exercises/ex_20_sit_ups.jpg';
import highJumpTakeoffImg from '../../assets/exercises/ex_55_lunge_knee_drive.jpg';
import squatJumpImg from '../../assets/exercises/ex_02_squat_jumps.jpg';
import jumpingJacksImg from '../../assets/exercises/ex_24_jumping_jacks.jpg';
import calfRaisesImg from '../../assets/exercises/ex_34_calf_raises.jpg';
import singleLegRdlImg from '../../assets/exercises/ex_33_single_leg_rdl.jpg';
import plankFrontImg from '../../assets/exercises/ex_04_plank_hold.jpg';
import plankSideImg from '../../assets/exercises/ex_13_side_plank.jpg';
import birdDogImg from '../../assets/exercises/ex_37_bird_dog.jpg';
import airSquatImg from '../../assets/exercises/ex_08_air_squats.jpg';
import broadJumpImg from '../../assets/exercises/ex_54_broad_jumps.jpg';
import supermanImg from '../../assets/exercises/ex_18_superman_hold.jpg';
import plankUpDownImg from '../../assets/exercises/ex_21_plank_up_down.jpg';
import mobilityStretchImg from '../../assets/exercises/ex_51_worlds_greatest_stretch.jpg';
import mobilityHipImg from '../../assets/exercises/ex_53_hip_90_90_switches.jpg';
import mobilityCatCowImg from '../../assets/exercises/ex_50_cat_cow_flow.jpg';

export interface ExercisePhase {
  phaseNumber: number;
  title: string;
  image: string;
  cue: string;
  noRepWarning?: string;
}

export interface ExecutionStep {
  step: number;
  title: string;
  detail: string;
}

export interface RankExercise {
  id: string;
  code?: 'PUSHUP' | 'SITUP' | 'HIGH_JUMP';
  name: string;
  category: 'PROVA_BANDO' | 'RISCALDAMENTO_STRADA' | 'FORZA' | 'CORE' | 'MOBILITA';
  locationHint: 'IN_PIEDI' | 'A_TERRA';
  summary: string;
  phases: ExercisePhase[];
  executionSteps?: ExecutionStep[];
}

/**
 * Catalogo illustrato esclusivamente con gli schizzi originali a matita di e-Dai,
 * dedicato ai soli esercizi fisici (esclusa la corsa) con corrispondenza rigorosa
 * tra immagine, esercizio e fasi regolamentari.
 */
export const EXERCISE_CATALOG: Record<string, RankExercise> = {
  PUSHUP: {
    id: 'PUSHUP',
    code: 'PUSHUP',
    name: 'Piegamenti sulle braccia',
    category: 'PROVA_BANDO',
    locationHint: 'A_TERRA',
    summary:
      'Prova ufficiale a tempo (60"). Corpo rigido in linea retta da testa a talloni, discesa controllata fino a 5 cm dal suolo e distensione completa.',
    phases: [
      {
        phaseNumber: 1,
        title: 'Assetto Regolamentare (Plank Alto)',
        image: pushupHighImg,
        cue: 'Mani sotto le spalle, addome e glutei contratti, braccia completamente distese. Nessun cedimento lombare.',
        noRepWarning:
          'No-Rep se i gomiti non si estendono completamente in alto o se il bacino cede verso terra.',
      },
    ],
    executionSteps: [
      {
        step: 1,
        title: 'Partenza (Braccia Distese)',
        detail: 'Corpo teso in linea retta, sguardo leggermente avanti, mani alla larghezza delle spalle.',
      },
      {
        step: 2,
        title: 'Discesa & Fermo Isometrico (90°)',
        detail: 'Piega i gomiti a ~45° rispetto al busto fino a portare il petto a 5 cm dal suolo senza spanciare.',
      },
      {
        step: 3,
        title: 'Spinta & Chiusura Completa',
        detail: 'Spingi in modo esplosivo ed estendi completamente i gomiti per validare la ripetizione.',
      },
    ],
  },

  SITUP: {
    id: 'SITUP',
    code: 'SITUP',
    name: 'Flessioni del busto (Addominali)',
    category: 'PROVA_BANDO',
    locationHint: 'A_TERRA',
    summary:
      'Prova ufficiale a tempo (120"). Piedi ben ancorati a terra, ginocchia flesse a 90°, salita controllata senza slancio delle braccia.',
    phases: [
      {
        phaseNumber: 1,
        title: 'Attivazione & Inizio Salita',
        image: crunchMidImg,
        cue: 'Parti con scapole e lombare a terra, ginocchia a 90° e piedi piatti. Espira e stacca le spalle senza tirare il collo.',
        noRepWarning: 'No-Rep se le scapole non toccano il suolo ad ogni discesa.',
      },
      {
        phaseNumber: 2,
        title: 'Chiusura Completa Busto-Cosce',
        image: situpTopImg,
        cue: 'Fletti completamente il busto portando i gomiti verso le ginocchia, mantenendo i piedi saldi a terra.',
        noRepWarning: 'No-Rep se sollevi i piedi da terra o usi lo slancio delle braccia.',
      },
    ],
    executionSteps: [
      {
        step: 1,
        title: 'Partenza Supina',
        detail: 'Schiena e scapole appoggiate a terra, ginocchia piegate a 90°, mani leggere dietro la nuca o al petto.',
      },
      {
        step: 2,
        title: 'Flessione Controllata',
        detail: 'Salita fluida guidata dall’addome, evitando rimbalzi lombari.',
      },
      {
        step: 3,
        title: 'Ritorno Completo',
        detail: 'Ridiscendi controllato fino al contatto delle scapole prima di iniziare la ripetizione successiva.',
      },
    ],
  },

  HIGH_JUMP: {
    id: 'HIGH_JUMP',
    code: 'HIGH_JUMP',
    name: 'Salto in alto — Propedeutici di Stacco',
    category: 'PROVA_BANDO',
    locationHint: 'IN_PIEDI',
    summary:
      'Prova incrementale se prevista a bando. Esercizi in piedi per sviluppare stacco monopodalico e spinta verticale esplosiva.',
    phases: [
      {
        phaseNumber: 1,
        title: 'Stacco Monopodalico (Spinta Ginocchio)',
        image: highJumpTakeoffImg,
        cue: 'Spingi forte con la gamba di stacco portando rapidamente verso l’alto il ginocchio libero e il braccio opposto.',
      },
      {
        phaseNumber: 2,
        title: 'Elevazione Verticale Pliometrica',
        image: squatJumpImg,
        cue: 'Caricamento rapido ed estensione completa di caviglie, ginocchia e anche per massimizzare la quota.',
      },
    ],
    executionSteps: [
      {
        step: 1,
        title: 'Rincorsa Curva (a J)',
        detail: 'Accelerazione progressiva controllata inclinando leggermente il busto verso l’interno della curva.',
      },
      {
        step: 2,
        title: 'Stacco Verticale',
        detail: 'Piede di stacco attivo, spinta verso l’alto (non verso l’asticella) con richiamo deciso del ginocchio libero.',
      },
      {
        step: 3,
        title: 'Valicamento & Richiamo Gambe',
        detail: 'Spalle verso il materasso, bacino alto sopra l’asticella e richiamo rapido delle gambe in uscita.',
      },
    ],
  },

  WARMUP_STREET: {
    id: 'WARMUP_STREET',
    name: 'Riscaldamento in Strada (100% in Piedi)',
    category: 'RISCALDAMENTO_STRADA',
    locationHint: 'IN_PIEDI',
    summary:
      'Attivazione articolare e muscolare progettata per strada, pista o parco: tutti gli esercizi si eseguono in piedi, senza mai appoggiarsi a terra.',
    phases: [
      {
        phaseNumber: 1,
        title: 'Attivazione Cardio & Spalle (Jumping Jacks)',
        image: jumpingJacksImg,
        cue: '45–60" a ritmo sciolto per alzare la temperatura corporea e mobilizzare il cingolo scapolare.',
      },
      {
        phaseNumber: 2,
        title: 'Mobilità Anca & Spinta (Lunge Knee Drive)',
        image: highJumpTakeoffImg,
        cue: '10 ripetizioni per lato in piedi: affondo controllato (senza appoggiare il ginocchio a terra) + spinta ginocchio alto.',
      },
      {
        phaseNumber: 3,
        title: 'Caviglie & Polpacci (Calf Raises)',
        image: calfRaisesImg,
        cue: '15–20 spinte lente sulle punte per preparare tendine d’Achille e dorsiflessione della caviglia.',
      },
      {
        phaseNumber: 4,
        title: 'Catena Posteriore in Piedi (Single-Leg RDL)',
        image: singleLegRdlImg,
        cue: '8 ripetizioni per gamba per attivare glutei, ischiocrurali ed equilibrio monopodalico prima di correre.',
      },
    ],
  },

  SQUAT_DRIVE: {
    id: 'SQUAT_DRIVE',
    name: 'Forza Gambe & Spinta (In Piedi)',
    category: 'FORZA',
    locationHint: 'IN_PIEDI',
    summary:
      'Potenziamento arti inferiori a corpo libero eseguibile ovunque in piedi (strada, parco o casa).',
    phases: [
      {
        phaseNumber: 1,
        title: 'Air Squat Controllato',
        image: airSquatImg,
        cue: 'Piedi larghezza spalle, ginocchia in linea con le punte, scendi controllato con schiena neutra e risali deciso.',
      },
      {
        phaseNumber: 2,
        title: 'Spinta Esplosiva (Broad Jump)',
        image: broadJumpImg,
        cue: 'Caricamento delle anche e salto controllato in avanti con atterraggio morbido sulle ginocchia.',
      },
      {
        phaseNumber: 3,
        title: 'Potenziamento Polpacci (Calf Raises)',
        image: calfRaisesImg,
        cue: 'Salita completa sulle punte con fermo 1" in alto e discesa lenta per proteggere tibie e caviglie.',
      },
    ],
  },

  PULLUP: {
    id: 'PULLUP',
    name: 'Dorso, Spalle & Forza Superiore',
    category: 'FORZA',
    locationHint: 'A_TERRA',
    summary:
      'Circuito complementare (a casa su tappetino) per rinforzare dorsali, scapole e braccia a supporto di trazioni/sospensione e piegamenti.',
    phases: [
      {
        phaseNumber: 1,
        title: 'Attivazione Dorsale (Superman Hold)',
        image: supermanImg,
        cue: 'Retrai le scapole e attiva dorso e glutei per 30" mantenendo lo sguardo verso il pavimento.',
      },
      {
        phaseNumber: 2,
        title: 'Resistenza Braccia & Spalle (Plank Up-Down)',
        image: plankUpDownImg,
        cue: 'Passaggio controllato da avambracci a mani alternando il braccio di spinta senza oscillare il bacino.',
      },
    ],
  },

  PLANK_CORE: {
    id: 'PLANK_CORE',
    name: 'Core Stability & Anti-Rotazione (Tappetino)',
    category: 'CORE',
    locationHint: 'A_TERRA',
    summary:
      'Circuito di stabilità del tronco (da eseguire a casa / su tappetino) per proteggere la zona lombare.',
    phases: [
      {
        phaseNumber: 1,
        title: 'Plank Frontale Isometrico',
        image: plankFrontImg,
        cue: 'Gomiti sotto le spalle, bacino neutro, glutei e addome attivi per 45".',
      },
      {
        phaseNumber: 2,
        title: 'Plank Laterale',
        image: plankSideImg,
        cue: 'Anca sollevata in linea con spalle e caviglie (30–45" per lato).',
      },
      {
        phaseNumber: 3,
        title: 'Bird-Dog Catena Posteriore',
        image: birdDogImg,
        cue: 'Estendi braccio e gamba opposti mantenendo il bacino parallelo al suolo.',
      },
    ],
  },

  MOBILITY_FLOW: {
    id: 'MOBILITY_FLOW',
    name: 'Defaticamento & Mobilità a Casa',
    category: 'MOBILITA',
    locationHint: 'A_TERRA',
    summary:
      'Protocollo rigenerativo completo da 20 min a casa su tappetino (usato in scarico o quando la Readiness è < 40%).',
    phases: [
      {
        phaseNumber: 1,
        title: 'World’s Greatest Stretch',
        image: mobilityStretchImg,
        cue: 'Affondo lungo con rotazione toracica per aprire flessori dell’anca, dorsali e caviglia.',
      },
      {
        phaseNumber: 2,
        title: 'Mobilità Anca 90/90',
        image: mobilityHipImg,
        cue: 'Rotazioni interne ed esterne controllate delle anche per ampiezza articolare.',
      },
      {
        phaseNumber: 3,
        title: 'Cat-Cow Lombare',
        image: mobilityCatCowImg,
        cue: 'Mobilizzazione segmentale della colonna con respirazione diaframmatica profonda.',
      },
    ],
  },
};

export const EXERCISE_LIST: RankExercise[] = Object.values(EXERCISE_CATALOG);
