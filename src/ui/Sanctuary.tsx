import { useMemo, useState } from 'react';
import { buy, deleteLayout, forgetCorner, goTo, loadLayout, placeDecor, saveCorner, saveLayout, setAvatar, setCompanion, setTheme } from '../core/actions';
import { ENV_BY_ID } from '../core/catalog';
import { ITEM_USE } from '../core/roomplan';
import { LAYERS } from '../audio/engine';
import { ENVS, HAIR_COLORS, ITEMS, ITEM_BY_ID, OUTFIT_COLORS, SKIN_TONES, SLOT_LABEL, type Item, type ItemCategory, type SlotId } from '../core/catalog';
import { levelFromXp, ownedItems, wallet, xpForLevel } from '../core/economy';
import type { Slices } from '../core/store';
import type { AvatarConfig } from '../core/types';
import { Empty, Icon, Sheet, Tabs, ui, useUi } from './common';
import { audio } from '../audio/engine';

const CAT_LABEL: Record<string, string> = { decor: 'Decorations', hair: 'Hair', outfit: 'Outfits', hat: 'Hats', glasses: 'Glasses', companion: 'Companions', companionAcc: 'Companion extras', theme: 'Room colours' };

function ItemCard({ item, owned, coins, level, equipped, onEquip, small }: { item: Item; owned: boolean; coins: number; level: number; equipped?: boolean; onEquip?: () => void; small?: boolean }) {
  const locked = !!item.minLevel && level < item.minLevel;
  const short = !owned && coins < item.price;
  return (
    <li className={`item${owned ? ' owned' : ''}${equipped ? ' equipped' : ''}${small ? ' small' : ''}`} data-testid={`item-${item.id}`}>
      <div className="item-art" style={{ ['--c' as string]: item.swatch }} aria-hidden="true">
        <span>{item.glyph}</span>
      </div>
      <div className="item-info">
        <strong>{item.name}</strong>
        {!small && item.blurb && <span className="hint">{item.blurb}</span>}
        {item.slot && !small && <span className="hint">Goes on: {SLOT_LABEL[item.slot].toLowerCase()}</span>}
        {!small && ITEM_USE[item.id]?.caps.length ? <span className="tag use" data-testid="usable">Usable</span> : null}
      </div>
      {owned ? (
        onEquip ? (
          <button className={`btn small${equipped ? ' on' : ''}`} aria-pressed={!!equipped} onClick={onEquip}>
            {equipped ? 'In use' : 'Use'}
          </button>
        ) : (
          <span className="tag moss">Owned</span>
        )
      ) : locked ? (
        <span className="tag" title={`Reach level ${item.minLevel} (${xpForLevel(item.minLevel!)} XP)`}>
          Level {item.minLevel}
        </span>
      ) : (
        <button
          className="btn small primary"
          disabled={short}
          title={short ? `You need ${item.price - coins} more coins` : `Buy for ${item.price} coins`}
          data-testid={`buy-${item.id}`}
          onClick={() => {
            const r = buy(item.id);
            if (r.ok) {
              audio.cue('coin');
              ui.toast(`${item.name} is yours.`, { tone: 'good', glyph: '🛍' });
            } else ui.toast(r.reason === 'funds' ? 'Not enough coins yet.' : r.reason === 'level' ? `Unlocks at level ${item.minLevel}.` : 'That did not go through.', { tone: 'warn' });
          }}
        >
          <Icon name="coin" size={14} /> {item.price}
        </button>
      )}
    </li>
  );
}

function Swatches({ colors, value, onPick, label }: { colors: string[]; value: string; onPick: (c: string) => void; label: string }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button key={c} role="radio" aria-checked={value === c} aria-label={`${label} ${c}`} className={`swatch-btn big${value === c ? ' on' : ''}`} style={{ background: c }} onClick={() => onPick(c)} />
      ))}
    </div>
  );
}

export function SanctuaryPanel({ s, getCamera, onReturn }: { s: Slices; getCamera: () => { pos: [number, number, number]; target: [number, number, number] } | undefined; onReturn: () => void }) {
  const { tab } = useUi();
  const cur = tab || 'shop';
  const w = useMemo(() => wallet(s.main, s.history), [s.main, s.history]);
  const owned = useMemo(() => ownedItems(s.main), [s.main.purchases]);
  const level = levelFromXp(w.xp).level;
  const [cat, setCat] = useState<ItemCategory | 'all'>('all');
  const [layoutName, setLayoutName] = useState('');
  const a = s.main.avatar;
  const shopItems = ITEMS.filter((i) => i.price > 0 && (cat === 'all' || i.cat === cat));
  const cats = ['all', 'decor', 'outfit', 'hair', 'hat', 'glasses', 'companion', 'companionAcc', 'theme'] as const;
  const ownedCount = ITEMS.filter((i) => i.price > 0 && owned.has(i.id)).length;
  const totalCount = ITEMS.filter((i) => i.price > 0).length;

  const wear = (k: keyof AvatarConfig, c: ItemCategory) => (
    <ul className="items grid">
      {ITEMS.filter((i) => i.cat === c && owned.has(i.id)).map((i) => (
        <ItemCard key={i.id} item={i} owned coins={w.coins} level={level} small equipped={a[k] === i.id} onEquip={() => setAvatar({ [k]: i.id })} />
      ))}
    </ul>
  );

  return (
    <Sheet title="My room" kicker={`Sanctuary · ${w.coins} coins · level ${level}`} onClose={ui.close}>
      <Tabs
        tabs={[
          { id: 'shop', label: 'Shop' },
          { id: 'decorate', label: 'Decorate' },
          { id: 'wardrobe', label: 'Wardrobe' },
          { id: 'companion', label: 'Companion' },
          { id: 'places', label: 'Places' },
        ]}
        value={cur}
        onChange={ui.setTab}
      />

      {cur === 'shop' && (
        <>
          <p className="hint">
            Everything here is bought with coins you earn by focusing — one per minute, plus bonuses. There is nothing to buy with real money, anywhere. You own {ownedCount} of {totalCount}.
          </p>
          <div className="row wrap filters">
            {cats.map((c) => (
              <button key={c} className={`chip${cat === c ? ' on' : ''}`} aria-pressed={cat === c} onClick={() => setCat(c)}>
                {c === 'all' ? 'Everything' : CAT_LABEL[c]}
              </button>
            ))}
          </div>
          <ul className="items">
            {shopItems.map((i) => (
              <ItemCard key={i.id} item={i} owned={owned.has(i.id)} coins={w.coins} level={level} />
            ))}
          </ul>
        </>
      )}

      {cur === 'decorate' && (
        <>
          <p className="hint">Each spot in the room holds one thing you own. Changes appear in the room straight away.</p>
          {(Object.keys(SLOT_LABEL) as SlotId[]).map((slot) => {
            const options = ITEMS.filter((i) => i.slot === slot && owned.has(i.id));
            const curId = s.main.layout.slots[slot] ?? '';
            return (
              <div key={slot} className="slot">
                <div className="row between">
                  <strong>{SLOT_LABEL[slot]}</strong>
                  <span className="hint">{curId ? ITEM_BY_ID[curId]?.name : 'Empty'}</span>
                </div>
                <div className="row wrap">
                  <button className={`chip${!curId ? ' on' : ''}`} aria-pressed={!curId} onClick={() => placeDecor(slot, '')}>
                    Empty
                  </button>
                  {options.map((i) => (
                    <button key={i.id} className={`chip${curId === i.id ? ' on' : ''}`} aria-pressed={curId === i.id} onClick={() => placeDecor(slot, i.id)} data-testid={`place-${i.id}`}>
                      <span aria-hidden="true">{i.glyph}</span> {i.name}
                    </button>
                  ))}
                  {options.length === 0 && <span className="hint">Nothing owned for this spot yet — see the shop.</span>}
                </div>
              </div>
            );
          })}
          <div className="slot">
            <strong>Room colours</strong>
            <div className="row wrap">
              {ITEMS.filter((i) => i.cat === 'theme' && owned.has(i.id)).map((i) => (
                <button key={i.id} className={`chip${s.main.layout.theme === i.id ? ' on' : ''}`} aria-pressed={s.main.layout.theme === i.id} onClick={() => setTheme(i.id)}>
                  <span className="swatch" style={{ background: i.swatch }} /> {i.name}
                </button>
              ))}
            </div>
          </div>
          <h4 className="sect">Saved layouts</h4>
          <form
            className="quick-add"
            onSubmit={(e) => {
              e.preventDefault();
              if (!layoutName.trim()) return;
              saveLayout(layoutName);
              setLayoutName('');
              ui.toast('Layout saved.', { tone: 'good' });
            }}
          >
            <input value={layoutName} maxLength={30} placeholder="Name this arrangement…" onChange={(e) => setLayoutName(e.target.value)} aria-label="Layout name" />
            <button className="btn small" type="submit" disabled={!layoutName.trim()}>
              Save current
            </button>
          </form>
          {s.main.savedLayouts.length === 0 ? (
            <p className="hint">Save an arrangement to come back to it later (up to eight).</p>
          ) : (
            <ul className="legend">
              {s.main.savedLayouts.map((l) => (
                <li key={l.name}>
                  <span>{l.name}</span>
                  <span className="hint">{Object.values(l.layout.slots).filter(Boolean).length} items</span>
                  <button className="btn small" onClick={() => loadLayout(l.name)}>
                    Restore
                  </button>
                  <button className="icon-btn small ghost" aria-label={`Delete layout ${l.name}`} onClick={() => deleteLayout(l.name)}>
                    <Icon name="trash" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {cur === 'wardrobe' && (
        <>
          <p className="hint">Your look updates live at the desk. Colours are free; styles you have not bought yet are in the shop.</p>
          <h4 className="sect">Skin</h4>
          <Swatches colors={SKIN_TONES} value={a.skin} onPick={(c) => setAvatar({ skin: c })} label="Skin tone" />
          <h4 className="sect">Hair</h4>
          {wear('hair', 'hair')}
          <Swatches colors={HAIR_COLORS} value={a.hairColor} onPick={(c) => setAvatar({ hairColor: c })} label="Hair colour" />
          <h4 className="sect">Outfit</h4>
          {wear('outfit', 'outfit')}
          <Swatches colors={OUTFIT_COLORS} value={a.outfitColor} onPick={(c) => setAvatar({ outfitColor: c })} label="Outfit colour" />
          <h4 className="sect">Hat</h4>
          {wear('hat', 'hat')}
          <h4 className="sect">Glasses</h4>
          {wear('glasses', 'glasses')}
        </>
      )}

      {cur === 'companion' && (
        <>
          <p className="hint">A companion keeps you company and dozes off once you have been focusing for a while. It needs no feeding, no check-ins, and never minds a day off.</p>
          <ul className="items">
            {ITEMS.filter((i) => i.cat === 'companion').map((i) => (
              <ItemCard key={i.id} item={i} owned={owned.has(i.id)} coins={w.coins} level={level} equipped={s.main.prefs.companion === i.id} onEquip={() => setCompanion(i.id)} />
            ))}
          </ul>
          <h4 className="sect">Extras</h4>
          <ul className="items grid">
            {ITEMS.filter((i) => i.cat === 'companionAcc').map((i) => (
              <ItemCard key={i.id} item={i} owned={owned.has(i.id)} coins={w.coins} level={level} small equipped={s.main.prefs.companionAcc === i.id} onEquip={() => setCompanion(s.main.prefs.companion, i.id)} />
            ))}
          </ul>
        </>
      )}

      {cur === 'places' && (
        <>
          <section className="card glow" data-testid="corner-card">
            <div className="kicker">Your favourite corner</div>
            {s.main.corner ? (
              <>
                <strong>{ENV_BY_ID[s.main.corner.env].name}</strong>
                <span className="hint">
                  Light: {s.main.corner.timeOfDay === 'auto' ? 'follows your clock' : s.main.corner.timeOfDay} · lamp {s.main.corner.lampOn ? 'on' : 'off'} · sound:{' '}
                  {Object.keys(s.main.corner.layers).length ? Object.keys(s.main.corner.layers).map((k) => LAYERS.find((l) => l.id === k)?.name ?? k).join(', ') : 'silence'}
                  {s.main.corner.camera ? ' · your camera view' : ''}
                </span>
                <div className="row wrap">
                  <button className="btn small primary" onClick={onReturn} data-testid="corner-return">
                    Return to it
                  </button>
                  <button className="btn small" onClick={() => { saveCorner(getCamera()); ui.toast('Corner updated to how things are now.', { tone: 'good' }); }}>
                    Update to how things are now
                  </button>
                  <button className="btn small ghost" onClick={() => forgetCorner()}>
                    Forget
                  </button>
                </div>
                <span className="hint">Returning restores the room, view, light and sound mix. It never starts a timer and never changes mute or volume.</span>
              </>
            ) : (
              <>
                <span className="hint">Found a room, an angle, a light and a sound you like? Keep them together, and come back to exactly this with one click.</span>
                <button className="btn small primary" onClick={() => { saveCorner(getCamera()); ui.toast('Saved. This is your corner now.', { tone: 'good', glyph: '🪑' }); }} data-testid="corner-save">
                  Keep this as my corner
                </button>
              </>
            )}
          </section>
          <p className="hint">Rooms open as you level up. Each one keeps its own camera view and grows in its own way.</p>
          <ul className="places">
            {ENVS.map((e) => {
              const locked = level < e.minLevel;
              const here = s.main.prefs.env === e.id;
              const count = s.history.sessions.filter((r) => r.envId === e.id && r.status !== 'abandoned').length;
              return (
                <li key={e.id} className={`place ${e.id}${here ? ' here' : ''}${locked ? ' locked' : ''}`}>
                  <div>
                    <strong>{e.name}</strong>
                    <span className="hint">{e.blurb}</span>
                    <span className="hint">{e.growth}</span>
                    <span className="hint">{count} session{count === 1 ? '' : 's'} here</span>
                  </div>
                  {locked ? (
                    <span className="tag">Opens at level {e.minLevel}</span>
                  ) : (
                    <button className={`btn small${here ? ' on' : ' primary'}`} disabled={here} onClick={() => goTo(e.id)} data-testid={`env-${e.id}`}>
                      {here ? 'You are here' : 'Go'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {level < 4 && <Empty glyph="🧭" title={`Level ${level} of 4 to open everything`}>About {Math.max(0, xpForLevel(level + 1) - w.xp)} XP to the next level — roughly {Math.ceil(Math.max(0, xpForLevel(level + 1) - w.xp) / 2)} minutes of focus.</Empty>}
        </>
      )}
    </Sheet>
  );
}
