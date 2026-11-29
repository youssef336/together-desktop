import { L, type Lines, pick } from '../domain/speech';
import type { Actor } from './actor';
import { type ActivityDef, type Ctx, effect, faceEachOther, play, type Step, wait } from './activity';

// Seasonal moments: a snowball fight in winter, a jump into the leaf pile in autumn.
// Built from steps like every other activity, so a drag or a new activity cancels them cleanly.

/** Initiator backs off to `gap` sprite px from the partner (a throwing distance). */
const standOff = (gap: number): Step => {
  let t = 0;
  return {
    name: 'walk:stand-off',
    enter: ({ initiator: i, partner: p, stage }) => {
      t = 0;
      const { left, right } = stage.bounds;
      let side = i.x <= p.x ? -1 : 1;
      let tx = p.x + side * stage.px(gap);
      if (tx < left || tx > right) {
        side = -side;
        tx = p.x + side * stage.px(gap);
      }
      tx = Math.max(left, Math.min(right, tx));
      p.stop('idle');
      i.walkTo(tx, p.y, { run: true });
    },
    update: ({ initiator: i, partner: p }, dt) => {
      t += dt;
      p.faceTowards(i);
      if (t > 15) i.stop();
      return i.arrived;
    },
  };
};

type Ammo = 'snowball' | 'balloon';

const HIT_LINES: Record<Ammo, Lines> = {
  snowball: { en: ['Brrr! 🥶', 'Cold cold cold!', 'Oh you did NOT!', 'In my face?! 😤'], eg: ['بررر! 🥶', 'ساقعة ساقعة!', 'لا لا لا ده كده كتير!', 'في وشي؟! 😤'] },
  balloon: { en: ['I’m soaked! 💦', 'SPLASH! 😂', 'My hair!! 😱', 'Ahh, refreshing actually 😎'], eg: ['اتغرقت! 💦', 'طرطشت! 😂', 'شعري!! 😱', 'آه، منعشة الصراحة 😎'] },
};

/** One throw: scoop up snow (or grab a water balloon), wind up, throw. `hit` decides if it lands on the face or flies past. */
const throwSnow = (who: 'initiator' | 'partner', hit: boolean, ammo: Ammo = 'snowball'): Step => {
  let t = 0;
  let thrown = false;
  let landed = false;
  const FLIGHT = 0.55;
  const pair = (c: Ctx): [Actor, Actor] => (who === 'initiator' ? [c.initiator, c.partner] : [c.partner, c.initiator]);
  return {
    name: 'throw-snow',
    enter: (c) => {
      t = 0;
      thrown = false;
      landed = false;
      const [a, b] = pair(c);
      a.faceTowards(b);
      b.faceTowards(a);
      a.animator.play('sit', { force: true, then: 'sit' }); // crouch and scoop
    },
    update: (c, dt) => {
      t += dt;
      const [a, b] = pair(c);
      const st = c.stage;
      if (ammo === 'balloon' && t < 0.1) a.animator.play('windup', { force: true, then: 'windup' });
      if (t > 0.7 && t < 0.8 && a.animator.clip !== 'windup') a.animator.play('windup', { force: true, then: 'windup' });
      if (!thrown && t >= 1.1) {
        thrown = true;
        a.animator.play('throw', { force: true, then: 'idle' });
        const from = { x: a.x + a.facing * st.px(8), y: a.y - st.px(30) };
        const to = hit ? { x: b.x, y: b.y - st.px(26) } : { x: b.x + (b.x > a.x ? 1 : -1) * st.px(30), y: b.y - st.px(10) };
        st.toss?.({ item: ammo, from, to, seconds: FLIGHT, arc: 10, land: hit ? 'splat' : 'past', floor: b.y });
        if (!hit) b.animator.play('duck', { force: true, then: 'idle' });
      }
      if (thrown && !landed && t >= 1.1 + FLIGHT) {
        landed = true;
        if (hit) {
          st.effect(ammo === 'balloon' ? 'splash' : 'snowpoof', b.x, b.y - st.px(26), 0.1);
          b.animator.play('hurt', { force: true, then: 'idle' });
          st.say(b, pick(HIT_LINES[ammo], st.rnd));
        } else {
          st.say(a, pick({ en: ['Missed! 😅', 'Hold still!', 'Next one…'], eg: ['جت جنبك! 😅', 'اثبت بقى!', 'الجاية بقى…'] }, st.rnd));
        }
      }
      return landed && t >= 1.1 + FLIGHT + 1;
    },
  };
};

const laugh = (): Step => ({
  name: 'laugh',
  update: ({ initiator, partner, stage }) => {
    stage.say(initiator, pick({ en: ['Hahaha ❄️', 'Truce? ☃️', 'Hot cocoa now? ☕'], eg: ['هههههه ❄️', 'هدنة؟ ☃️', 'كاكاو سخن بقى؟ ☕'] }, stage.rnd));
    stage.effect('hearts', (initiator.x + partner.x) / 2, Math.min(initiator.y, partner.y) - stage.px(38), 1.6);
    return true;
  },
});

export const SNOWBALL_FIGHT: ActivityDef = {
  id: 'snowball-fight', label: 'Snowball fight', emoji: '❄️', cooldown: 240,
  description: 'They back off, scoop up snow and throw it at each other — then laugh.',
  build: ({ stage }) => {
    const rounds = 2 + Math.floor(stage.rnd() * 2);
    const steps: Step[] = [
      {
        name: 'say',
        update: ({ initiator, stage: st }) => {
          st.say(initiator, pick({ en: ['Snowball fight! ❄️', 'Catch! ☃️'], eg: ['حرب كور تلج! ❄️', 'خد دي! ☃️'] }, st.rnd));
          return true;
        },
      },
      standOff(44),
      faceEachOther(),
    ];
    for (let r = 0; r < rounds; r++) {
      steps.push(throwSnow('initiator', stage.rnd() < 0.7));
      steps.push(throwSnow('partner', stage.rnd() < 0.7));
    }
    steps.push(play('happy', 'happy', 0.1), laugh(), wait(2));
    return steps;
  },
};

/** Both run into the leaf pile and jump in; leaves fly everywhere. */
export const LEAF_JUMP: ActivityDef = {
  id: 'leaf-jump', label: 'Jump in the leaves', emoji: '🍂', cooldown: 300,
  description: 'They run and jump into the pile of autumn leaves.',
  build: () => {
    let t = 0;
    let hops = 0;
    const jump: Step = {
      name: 'jump-in',
      enter: () => {
        t = 0;
        hops = 0;
      },
      update: ({ initiator: i, partner: p, stage }, dt) => {
        t += dt;
        const due = Math.floor(t / 0.7);
        if (due > hops && hops < 3) {
          hops++;
          for (const a of [i, p]) {
            a.animator.play('jump', { force: true, then: 'idle' });
            stage.leafBurst?.(a.x);
          }
        }
        return t > 2.6;
      },
    };
    return [
      {
        name: 'say',
        update: ({ initiator, stage }) => {
          stage.say(initiator, L('Leaf pile! 🍂', 'كومة ورق! 🍂'));
          return true;
        },
      },
      {
        name: 'walk:to-pile',
        enter: ({ initiator: i, partner: p, stage }) => {
          const mid = (i.x + p.x) / 2;
          i.walkTo(mid - stage.px(8), i.y, { run: true });
          p.walkTo(mid + stage.px(8), p.y, { run: true });
        },
        update: ({ initiator: i, partner: p }) => i.arrived && p.arrived,
      },
      jump,
      play('cheer', 'happy', 1.2),
      effect('sparkle', 'between', 1),
    ];
  },
};

/** Summer: water balloons. */
export const BALLOON_FIGHT: ActivityDef = {
  id: 'balloon-fight', label: 'Water balloon fight', emoji: '💦', cooldown: 240,
  description: 'Too hot: they throw water balloons at each other.',
  build: ({ stage }) => {
    const rounds = 2 + Math.floor(stage.rnd() * 2);
    const steps: Step[] = [
      {
        name: 'say',
        update: ({ initiator, stage: st }) => {
          st.say(initiator, pick({ en: ['Too hot! Water balloons! 💦', 'Catch! 🎈'], eg: ['حر! حرب بلالين مية! 💦', 'خد دي! 🎈'] }, st.rnd));
          return true;
        },
      },
      standOff(40),
      faceEachOther(),
    ];
    for (let r = 0; r < rounds; r++) {
      steps.push(throwSnow('initiator', stage.rnd() < 0.75, 'balloon'));
      steps.push(throwSnow('partner', stage.rnd() < 0.75, 'balloon'));
    }
    steps.push(play('happy', 'happy', 0.1), {
      name: 'laugh',
      update: ({ initiator, partner, stage: st }) => {
        st.say(partner, pick({ en: ['Hahaha, we’re soaked 😂', 'Again tomorrow? 💦'], eg: ['ههههه اتبلّينا 😂', 'بكرة تاني؟ 💦'] }, st.rnd));
        st.effect('hearts', (initiator.x + partner.x) / 2, Math.min(initiator.y, partner.y) - st.px(38), 1.6);
        return true;
      },
    }, wait(2));
    return steps;
  },
};

export const SEASONAL_MOMENTS: ActivityDef[] = [SNOWBALL_FIGHT, LEAF_JUMP, BALLOON_FIGHT];
