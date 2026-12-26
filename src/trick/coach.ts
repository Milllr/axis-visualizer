import type { Family, Grab, Trick } from './language.ts';
import type { Place } from './take.ts';

export type Phase = 'set' | 'pop' | 'throw' | 'air' | 'spot' | 'land';
export type Lesson = Readonly<Record<Phase | 'is', string>>;
type Side = Trick['side'];

const LESSONS: Readonly<Record<Family, (lead: Side, trail: Side, ahead: 'landing' | 'takeoff') => Lesson>> = {
  spin: (lead) => ({
    is: 'a spin goes straight around, your head stays over your feet',
    set: 'wind your arms and shoulders away from the spin',
    pop: 'stand up hard, legs straight as you leave',
    throw: 'let the wind up go, shoulders first, hips follow',
    air: 'knees up, chest tall, eyes level',
    spot: `look over your ${lead} shoulder for the landing`,
    land: 'feet flat, bend to soak it up',
  }),
  cork: (lead) => ({
    is: 'a cork tips you back toward the takeoff while you spin',
    set: 'wind up a little more than for a three',
    pop: 'stand all the way up before you tip',
    throw: `drop your ${lead} shoulder back and look over it`,
    air: `stay small, eyes over your ${lead} shoulder`,
    spot: 'find the landing with half a spin to go',
    land: 'arms forward, stand it up, soak it up',
  }),
  bio: (lead, _, ahead) => ({
    is: 'a bio tips you forward toward the landing while you spin',
    set: 'wind up like a spin, tipped slightly forward',
    pop: 'go up first, then let it tip',
    throw: `let your chest tip toward the ${ahead} as you spin`,
    air: `stay small, chest toward the ${ahead}`,
    spot: `look over your ${lead} shoulder for the landing`,
    land: 'bring your chest up and let your feet come round',
  }),
  misty: (lead, trail) => ({
    is: 'a misty is a frontflip thrown off to the side, with a spin in it',
    set: 'chest forward first, then start the spin',
    pop: 'go up first, you need the height',
    throw: `${trail} hand forward and across your body`,
    air: 'roll sideways, back to the ground at halfway',
    spot: `look under your ${lead} shoulder and keep looking`,
    land: 'bring your chest up and pull your feet round',
  }),
  rodeo: (lead) => ({
    is: 'a rodeo is a backflip with your shoulders turned, so it spins too',
    set: 'like a backflip, with a little turn in your shoulders',
    pop: 'stand all the way up and get your height first',
    throw: `let your eyes flop back over your ${lead} shoulder`,
    air: 'bring your feet up and stay small',
    spot: 'find the landing upside down and keep staring at it',
    land: 'let go and swing your feet under you',
  }),
  flatspin: (lead) => ({
    is: 'a flatspin lays you back until you spin level with the ground',
    set: 'arms in front, shoulders tall, eyes ahead',
    pop: 'push off hard with your hips driving forward',
    throw: `drop your ${lead} arm behind you as your hips open`,
    air: 'tuck to speed up, stretch to slow down',
    spot: 'flip your eyes over to find the landing again',
    land: 'stretch your legs to slow it, then bend your knees',
  }),
  dspin: (lead) => ({
    is: `a d spin drops you over your ${lead} shoulder, further back than a cork`,
    set: 'wind up big and start the spin hard',
    pop: 'stand up before you drop the shoulder',
    throw: `drop your ${lead} shoulder and look back at the takeoff`,
    air: 'stay small, eyes back at the takeoff',
    spot: 'look for the landing after one full spin',
    land: 'eyes on the landing, then stretch out and soak it up',
  }),
  backflip: () => ({
    is: 'a backflip goes straight over backwards, no spin at all',
    set: 'eyes forward, chest tall, do not sit back',
    pop: 'jump straight up, not back',
    throw: 'drive your knees up and your toes over your head',
    air: 'keep looking up and back',
    spot: 'start looking for the ground from the top',
    land: 'stay tucked if short, open up if early',
  }),
  frontflip: () => ({
    is: 'a frontflip goes straight over forwards, no spin at all',
    set: 'stay tall, do not dive',
    pop: 'straight up first, then flip',
    throw: 'drive your chest and arms forward',
    air: 'tuck tight, you go blind for a moment',
    spot: 'see the sky, then look for the landing',
    land: 'open the tuck, hands forward',
  }),
  lincoln: (lead) => ({
    is: `a lincoln loop is a cartwheel in the air, over your ${lead} shoulder`,
    set: 'arms out to the side, ready to swing',
    pop: 'straight up before you tip',
    throw: `drop your ${lead} shoulder straight down toward your hip`,
    air: 'toes stay forward, roll like a cartwheel',
    spot: 'keep one point ahead of you in sight',
    land: 'see the landing and stretch your legs',
  }),
};
const TURNED: Partial<Record<Family, { readonly like: Family; readonly is: string }>> = {
  cork: { like: 'bio', is: 'a switch cork feels like a bio, tipping toward the takeoff' },
  bio: { like: 'cork', is: 'a switch bio feels like a cork, tipping toward the landing' },
  misty: { like: 'rodeo', is: 'a switch misty feels like a rodeo, going toward the landing' },
  rodeo: { like: 'misty', is: 'a switch rodeo feels like a misty, going toward the takeoff' },
  flatspin: { like: 'misty', is: 'a switch flatspin goes in chest first, toward the takeoff' },
  dspin: { like: 'misty', is: 'a switch d spin goes in chest first, toward the takeoff' },
};

export const lessonOf = ({ family, side, switch: backwards }: Trick): Lesson => {
  const turned = backwards ? TURNED[family] : undefined;
  const lesson = LESSONS[turned?.like ?? family](side, side === 'left' ? 'right' : 'left', backwards ? 'takeoff' : 'landing');
  return { ...lesson, is: turned?.is ?? lesson.is };
};

export const HOLDS: Readonly<Record<Place, Readonly<Record<Grab, string>>>> = {
  snow: {
    none: 'hands quiet and in front',
    safety: 'hand straight down to its own ski, outside, under the boot',
    mute: 'hand across both shins to the other ski, skis crossed',
    tail: 'hand down behind you to its own tail, heels pulled up',
    japan: 'hand behind your own knee to the inside of the other ski',
    truck: 'a hand on the front of each ski, legs nearly straight',
    blunt: 'hand capped over the very end of its own tail',
    critical: 'hand across to the inside of the other ski, skis not crossed',
    stale: 'hand behind you to the other ski, near the tail',
    cuban: 'a stale held at the very end of the tail',
    nose: 'hand on the very tip of its own ski, that leg long',
  },
  trampoline: {
    none: 'hands quiet and in front',
    safety: 'hand straight down to the outside of its own foot',
    mute: 'hand across both shins to the outside of the other foot',
    tail: 'hand down behind you to its own heel, heels pulled up',
    japan: 'hand behind your own knee to the inside of the other foot',
    truck: 'a hand on the toes of each foot, legs nearly straight',
    blunt: 'hand behind you, right on the end of its own heel',
    critical: 'hand across to the inside of the other foot',
    stale: 'hand behind you to the other heel',
    cuban: 'hand behind you, right on the end of the other heel',
    nose: 'hand on the toes of its own foot, that leg long',
  },
};
