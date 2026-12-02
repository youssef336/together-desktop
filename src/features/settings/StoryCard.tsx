import { useState } from 'react';
import { ANIMAL_LABEL } from '../../domain/pets';
import { AGE_LABEL, babyAge, DEFAULT_STORY, growUp, nextAge, progress, SPEED_LABEL, STAGE_LABEL, STORY_SPEEDS, type Story, storyOf } from '../../domain/story';
import { useApp } from '../../stores/app-store';
import { Button, Card, Chips, Label, Toggle } from '../../ui/controls';

const NEXT: Record<Story['stage'], string | null> = {
  dating: '💍 Make him propose now',
  engaged: '👰 Have the wedding now',
  married: '🤰 Good news now',
  expecting: '👶 The baby comes now',
  parents: null,
  divorced: '💞 Get back together now',
};

const CUSTODY: Record<string, string> = { mum: 'lives with mum', dad: 'lives with dad', both: 'a week with each' };

/** Their story (proposal → wedding → baby) and the animals that visit. */
export function StoryCard() {
  const s = useApp((st) => st.settings);
  const save = useApp((st) => st.saveSettings);
  const story = storyOf(s.story);
  const [confirmReset, setConfirmReset] = useState(false);
  const set = (patch: Partial<Story>) => void save({ story: { ...story, ...patch } });
  const pct = Math.round(progress(story) * 100);
  const age = babyAge(story);
  const next = nextAge(story);
  const pets = s.pets ?? [];

  return (
    <>
      <Card>
        <h2 className="mb-1 font-pixel text-xl">💍 Their story</h2>
        <p className="mb-3 text-sm text-ink-soft">
          Every hug, coffee, dance and making-up after a fight adds love. With enough love he proposes; after the engagement
          comes the wedding (a suit, a white dress, a zaffa, a cake); then good news, a belly that grows, midnight cravings,
          and a stork with a baby — with a sebou. You name the baby.
        </p>
        <Toggle label="Let their story move on" checked={story.enabled} onChange={(enabled) => set({ enabled })} />
        <div className="my-2">
          <Label>Speed</Label>
          <Chips options={STORY_SPEEDS} value={story.speed} labels={SPEED_LABEL} onChange={(speed) => set({ speed })} />
        </div>
        <div className="mt-3 rounded-xl border-2 border-line p-3">
          <div className="font-pixel text-lg">{STAGE_LABEL[story.stage]}</div>
          {story.babyName && (
            <div className="text-sm">
              Baby: <b>{story.babyName}</b> {story.babyKind === 'girl' ? '💗' : '💙'}
              {age !== 'none' && <> · {AGE_LABEL[age]}</>}
              {story.childAway && <> · away from home</>}
              {story.stage === 'divorced' && story.custody && <> · {CUSTODY[story.custody]}</>}
            </div>
          )}
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-sunk">
            <div className="h-full bg-rose" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1 text-xs text-ink-soft">{story.stage === 'parents' ? `Growing up: ${pct}%` : story.stage === 'divorced' ? `Back together: ${pct}%` : `Next step: ${pct}%`}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {NEXT[story.stage] && <Button onClick={() => set({ forceNext: true, enabled: true })}>{NEXT[story.stage]}</Button>}
            {next && !story.childAway && <Button onClick={() => set({ childBornAt: growUp(story).childBornAt })}>🎂 Grow up now → {AGE_LABEL[next]}</Button>}
            {confirmReset ? (
              <>
                <Button onClick={() => setConfirmReset(false)}>Cancel</Button>
                <Button tone="danger" onClick={() => (set({ ...DEFAULT_STORY, stageAt: Date.now(), speed: story.speed }), setConfirmReset(false))}>
                  Yes, start over
                </Button>
              </>
            ) : (
              <Button tone="ghost" onClick={() => setConfirmReset(true)}>
                Start over…
              </Button>
            )}
          </div>
          <p className="mt-2 text-xs text-ink-soft">“Now” happens as soon as both of them are free on the desktop.</p>
        </div>
      </Card>

      <Card>
        <h2 className="mb-1 font-pixel text-xl">🐾 Animals</h2>
        <p className="mb-2 text-sm text-ink-soft">
          Now and then a dog, a cat or a few pigeons wander in (a penguin in winter, a squirrel in autumn). They pet and feed
          them; a dog that trusts one of them follows them around — and then they ask you if it can stay. Right-click an
          animal for more (or tell the dog to go and bite the other one 😈).
        </p>
        <Toggle label="Animals visit now and then" checked={s.animalsOn ?? true} onChange={(animalsOn) => void save({ animalsOn })} />
        {pets.length > 0 && (
          <ul className="mt-2 text-sm">
            {pets.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-1">
                <span>
                  {ANIMAL_LABEL[p.species].emoji} <b>{p.name}</b>
                </span>
                <Button tone="ghost" onClick={() => void save({ pets: pets.filter((x) => x.id !== p.id) })}>
                  Let go
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
