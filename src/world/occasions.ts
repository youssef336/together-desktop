import { type Occasion, occasionOn } from '../domain/occasions';
import { L, pick } from '../domain/speech';
import { artCanvas, PROPS } from '../pixel/animals';
import type { Box } from '../pixel/draw';
import type { World } from './runtime';

/**
 * Special days on the desktop. Ramadan hangs lanterns over them (and they talk about iftar at
 * sunset); on Eid they wish each other a happy Eid and ask for their eidiya; Valentine's Day is
 * all hearts and a rose; New Year's Eve has a burst of stars at midnight-ish.
 */
export class Occasions {
  current: Occasion | null = null;
  /** Previewed from the menu (until this world time). */
  private preview: { occasion: Occasion; until: number } | null = null;
  private checkAt = 0;
  private greetedKey = '';
  private greetAt = 20;
  private lineAt = 90;

  constructor(private readonly w: World) {}

  previewNow(o: Occasion): void {
    this.preview = { occasion: o, until: this.w.time + 600 };
    this.current = o;
    this.greetedKey = '';
    this.greetAt = this.w.time + 1;
    this.w.renderer.dirty = true;
    this.w.kick();
  }

  update(): boolean {
    const w = this.w;
    let changed = false;
    if (w.time >= this.checkAt) {
      this.checkAt = w.time + 600;
      if (this.preview && w.time > this.preview.until) this.preview = null;
      const next = this.preview?.occasion ?? occasionOn(new Date());
      if (next !== this.current) {
        this.current = next;
        changed = true;
      }
    }
    const o = this.current;
    if (!o || w.runner || w.game || w.actors.length === 0) return changed;
    const free = w.actors.filter((a) => a.mode === 'free' && a.arrived);
    const key = `${o}|${new Date().toDateString()}`;
    if (this.greetedKey !== key && w.time >= this.greetAt && free.length === w.actors.length) {
      this.greetedKey = key;
      this.greet(o);
      return true;
    }
    if (w.time >= this.lineAt && free.length) {
      this.lineAt = w.time + 240 + w.rnd() * 240;
      const a = free[Math.floor(w.rnd() * free.length)]!;
      const hour = new Date().getHours();
      const lines = {
        ramadan: hour >= 17 && hour <= 19
          ? { en: ['Almost iftar! 🍲', 'Dates and water first 🌙'], eg: ['قربنا نفطر! 🍲', 'بلحة وميّة الأول 🌙'] }
          : { en: ['Ramadan Kareem 🌙', 'I miss coffee… ☕😩', 'Konafa tonight? 🍯'], eg: ['رمضان كريم 🌙', 'وحشتني القهوة… ☕😩', 'كنافة النهارده؟ 🍯'] },
        'eid-fitr': { en: ['Happy Eid! 🎉', 'Where’s my eidiya? 💸', 'Kahk! 🍪'], eg: ['كل سنة وانت طيب! 🎉', 'فين عيديتي؟ 💸', 'كحك! 🍪'] },
        'eid-adha': { en: ['Eid Mubarak! 🐑', 'Fatta for lunch 😋'], eg: ['عيد أضحى مبارك! 🐑', 'فتة على الغدا 😋'] },
        valentine: { en: ['Be my Valentine? 💘', 'I love you more 🥰'], eg: ['تبقى الفالنتاين بتاعي؟ 💘', 'أنا بحبك أكتر 🥰'] },
        'new-year': { en: ['Happy New Year! 🎆', 'New year, same love ❤️'], eg: ['سنة سعيدة! 🎆', 'سنة جديدة وحب قديم ❤️'] },
      }[o];
      w.say(a, pick(lines, w.rnd));
      if (o === 'valentine') w.effect('hearts', a.x, a.y - w.px(38), 1.5);
      return true;
    }
    return changed;
  }

  private greet(o: Occasion): void {
    const w = this.w;
    const [a, b] = w.actors;
    if (!a) return;
    switch (o) {
      case 'ramadan':
        w.say(a, L('Ramadan Kareem! 🌙', 'رمضان كريم! 🌙'));
        if (b) window.setTimeout(() => w.say(b, L('Allahu akram 🏮', 'الله أكرم 🏮')), 1800);
        break;
      case 'eid-fitr':
      case 'eid-adha':
        if (b) w.startActivity('hug', a.id);
        window.setTimeout(() => {
          w.say(a, o === 'eid-fitr' ? L('Happy Eid! 🎉', 'كل سنة وانت طيب! 🎉') : L('Eid Mubarak! 🐑', 'عيد أضحى مبارك! 🐑'));
          if (b) window.setTimeout(() => w.say(b, L('Eidiya please 💸😁', 'العيدية بقى 💸😁')), 2000);
          w.effect('gift', a.x, a.y - w.px(40), 2);
          w.kick();
        }, 5500);
        break;
      case 'valentine':
        if (b) w.startActivity('gift', a.id);
        window.setTimeout(() => {
          w.effect('rose', a.x, a.y - w.px(40), 3);
          w.screen('love', 5);
          w.say(a, L('Happy Valentine’s 💘', 'فالنتاين سعيد 💘'));
          w.kick();
        }, 4000);
        break;
      case 'new-year':
        w.effect('love', (a.x + (b?.x ?? a.x)) / 2, a.y - w.px(60), 3);
        w.effect('star', a.x, a.y - w.px(50), 2);
        w.say(a, L('Happy New Year! 🎆', 'سنة سعيدة! 🎆'));
        if (b) window.setTimeout(() => w.say(b, L('Another year with you ❤️', 'سنة كمان معاك ❤️')), 1800);
        break;
    }
    w.kick();
  }

  /** Lanterns over their heads in Ramadan and on Eid al-Fitr. */
  draw(ctx: CanvasRenderingContext2D): Box[] {
    const o = this.current;
    if (o !== 'ramadan' && o !== 'eid-fitr') return [];
    const w = this.w;
    const shown = w.actors.filter((a) => !a.hidden);
    if (!shown.length) return [];
    const s = w.scale;
    const cx = shown.reduce((t, a) => t + a.x, 0) / shown.length;
    const y = Math.min(...shown.map((a) => a.y)) - 62 * s;
    const img = artCanvas('lantern', PROPS.lantern);
    const boxes: Box[] = [];
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const [i, dx] of [-36, -12, 12, 36].entries()) {
      const x = Math.round(cx + dx * s);
      const drop = (i % 2) * 6 * s;
      ctx.fillStyle = '#3a2a35';
      ctx.fillRect(x - Math.max(1, s / 3), y - 14 * s, Math.max(1, s / 2), 14 * s + drop);
      ctx.drawImage(img, Math.round(x - (img.width * s) / 2), y + drop, img.width * s, img.height * s);
      boxes.push({ x: x - img.width * s, y: y - 14 * s - 2, w: img.width * s * 2, h: (img.height + 14) * s + drop + 4 });
    }
    // A crescent between them.
    ctx.fillStyle = '#f8d86a';
    const mx = Math.round(cx);
    const my = y - 22 * s;
    for (const [dx, dy, h] of [[0, 0, 7], [1, -1, 2], [1, 6, 2], [-1, 1, 5]] as const) ctx.fillRect(mx + dx * s, my + dy * s, s, h * s);
    boxes.push({ x: mx - 3 * s, y: my - 3 * s, w: 6 * s, h: 12 * s });
    ctx.restore();
    return boxes;
  }
}
