import { potentialOf, skillsOf } from '@/engine/skillEngine';
import { PageHeader } from '@/components/PageHeader';
import { Copy, Download, Play, Plus, Save, Trash2, Upload } from 'lucide-react';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DEFAULT_PACK_ID, packErrors, packFromGame, parsePack, seedPack } from '@/data/pack';
import {
  blankPromotion,
  blankTagTeam,
  blankTitle,
  blankWrestler,
  nextId,
  removePromotion,
  removeWrestler,
  setContract,
  setHolders,
  upsert,
} from '@/data/packEdit';
import { regionName } from '@/engine/regionEngine';
import { cn } from '@/lib/utils';
import { pickGameData, useGameStore } from '@/store/gameStore';
import { usePackStore } from '@/store/packStore';
import {
  ALIGNMENTS,
  BOOKING_STYLES,
  type Contract,
  PERSONALITIES,
  type Promotion,
  PUSH_LEVELS,
  REGION_IDS,
  type TagTeam,
  type Relationship,
  RELATIONSHIP_TYPES,
  type StaffMember,
  STAFF_ROLES,
  type Title,
  TITLE_TIERS,
  type TrainingSchool,
  type Wrestler,
} from '@/types/game';
import { seedRelationships, seedSchools, seedStaff } from '@/data';
import { cleanRelationships, PERSONAL_LABELS } from '@/engine/relationshipEngine';
import { STAFF_ROLE_LABELS, staffAskingWage } from '@/engine/staffEngine';
import type { DataPack } from '@/types/pack';

type Tab = 'Wrestlers' | 'Promotions' | 'Titles' | 'Tag teams' | 'Staff' | 'Schools' | 'Relationships';
type Status = { kind: 'ok' | 'error'; text: string } | null;

/** Editorul de date (Faza 21): pachetele de la care pornește un joc nou, separate de salvări. */
export function EditorPage() {
  const navigate = useNavigate();
  const { packs, savePack, deletePack } = usePackStore();
  const newGameFromPack = useGameStore((s) => s.newGameFromPack);
  const [draft, setDraft] = useState<DataPack>(() => seedPack());
  const [tab, setTab] = useState<Tab>('Wrestlers');
  const [status, setStatus] = useState<Status>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const errors = useMemo(() => packErrors(draft), [draft]);
  const isDefault = draft.id === DEFAULT_PACK_ID;
  const saved = packs.some((p) => p.id === draft.id);

  function open(pack: DataPack) {
    setDraft(structuredClone(pack));
    setStatus(null);
  }

  function copyAs(pack: DataPack, name: string) {
    const { description: _d, ...rest } = structuredClone(pack);
    open({ ...rest, id: crypto.randomUUID(), name });
  }

  function handleExport() {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'pack'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport(file: File) {
    try {
      const pack = parsePack(JSON.parse(await file.text()));
      // Un pachet importat primește un id nou dacă se suprapune cu cel implicit sau cu unul existent.
      const id = pack.id === DEFAULT_PACK_ID || packs.some((p) => p.id === pack.id) ? crypto.randomUUID() : pack.id;
      open({ ...pack, id });
      const problems = packErrors(pack);
      setStatus(
        problems.length === 0
          ? { kind: 'ok', text: `Imported "${pack.name}". Save it to keep it.` }
          : { kind: 'error', text: `Imported "${pack.name}" with ${problems.length} problem(s) to fix before playing.` },
      );
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Could not read the file.' });
    }
  }

  function handleStart() {
    if (!window.confirm(`Start a new game with "${draft.name}"? Your current save will be deleted.`)) return;
    newGameFromPack(draft);
    navigate('/roster');
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Editor"
        help={
          <p>
          Data packs are the worlds a new game starts from, kept apart from your saves. Copy the default world (or
          your current game), edit wrestlers, promotions, titles and teams, then save, export or start a new game with
          it. Packs you make are your own; the default world is fictional.
          </p>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Packs</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <PackChip active={isDefault} onClick={() => open(seedPack())}>
            Default world
          </PackChip>
          {packs.map((p) => (
            <PackChip key={p.id} active={draft.id === p.id} onClick={() => open(p)}>
              {p.name}
            </PackChip>
          ))}
          <span className="mx-1 h-5 w-px bg-border" />
          <Button size="sm" variant="outline" onClick={() => copyAs(seedPack(), 'My world')}>
            <Copy /> New from default
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => open(packFromGame(pickGameData(useGameStore.getState()), crypto.randomUUID(), 'From my game'))}
          >
            <Copy /> New from current game
          </Button>
          <Button size="sm" variant="outline" onClick={() => fileInput.current?.click()}>
            <Upload /> Import JSON
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleImport(file);
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Pack name">
              <Input value={draft.name} disabled={isDefault} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="w-56" />
            </Field>
            <Field label="Start date">
              <Input type="date" value={draft.startDate} disabled={isDefault} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} className="w-40" />
            </Field>
            <Field label="Player promotion">
              <NativeSelect
                value={draft.playerPromotionId}
                disabled={isDefault}
                onChange={(v) => setDraft({ ...draft, playerPromotionId: v })}
                options={draft.promotions.map((p) => [p.id, p.name])}
              />
            </Field>
            <div className="ml-auto flex flex-wrap gap-2">
              {!isDefault && (
                <Button
                  onClick={() => {
                    savePack(draft);
                    setStatus({ kind: 'ok', text: `Saved "${draft.name}".` });
                  }}
                >
                  <Save /> Save pack
                </Button>
              )}
              <Button variant="outline" onClick={handleExport}>
                <Download /> Export JSON
              </Button>
              <Button variant="outline" disabled={errors.length > 0} onClick={handleStart}>
                <Play /> New game with this pack
              </Button>
              {saved && (
                <Button
                  variant="ghost"
                  className="text-red-400"
                  onClick={() => {
                    if (!window.confirm(`Delete the pack "${draft.name}"?`)) return;
                    deletePack(draft.id);
                    open(seedPack());
                  }}
                >
                  <Trash2 /> Delete
                </Button>
              )}
            </div>
          </div>
          <Field label="Description">
            <Input
              value={draft.description ?? ''}
              disabled={isDefault}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </Field>
          {isDefault && <p className="text-sm text-muted-foreground">The default world is read-only: copy it to edit.</p>}
          {status && <p className={status.kind === 'ok' ? 'text-sm text-emerald-400' : 'text-sm text-red-400'}>{status.text}</p>}
          {errors.length > 0 && (
            <ul className="space-y-0.5 text-sm text-red-400">
              {errors.slice(0, 10).map((e) => (
                <li key={e}>• {e}</li>
              ))}
              {errors.length > 10 && <li>…and {errors.length - 10} more</li>}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="flex w-fit max-w-full overflow-x-auto rounded-lg border p-0.5" role="tablist">
        {(['Wrestlers', 'Promotions', 'Titles', 'Tag teams', 'Staff', 'Schools', 'Relationships'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn('shrink-0 whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium', tab === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            {t}
          </button>
        ))}
      </div>

      <fieldset disabled={isDefault} className="min-w-0">
        {tab === 'Wrestlers' && <WrestlersTab pack={draft} onChange={setDraft} />}
        {tab === 'Promotions' && <PromotionsTab pack={draft} onChange={setDraft} />}
        {tab === 'Titles' && <TitlesTab pack={draft} onChange={setDraft} />}
        {tab === 'Tag teams' && <TagTeamsTab pack={draft} onChange={setDraft} />}
        {tab === 'Staff' && <StaffTab pack={draft} onChange={setDraft} />}
        {tab === 'Schools' && <SchoolsTab pack={draft} onChange={setDraft} />}
        {tab === 'Relationships' && <RelationshipsTab pack={draft} onChange={setDraft} />}
      </fieldset>
    </div>
  );
}

type TabProps = { pack: DataPack; onChange: (pack: DataPack) => void };

/** O listă în stânga și formularul elementului ales în dreapta. */
function ListEditor<T extends { id: string; name: string }>({
  items,
  selectedId,
  onSelect,
  onAdd,
  addLabel,
  sub,
  children,
}: {
  items: readonly T[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  onAdd: () => void;
  addLabel: string;
  sub?: (item: T) => string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <div className="space-y-2">
        <Button size="sm" variant="outline" onClick={onAdd} className="w-full">
          <Plus /> {addLabel}
        </Button>
        <ul className="max-h-[32rem] overflow-y-auto rounded-lg border text-sm">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                className={cn('w-full px-3 py-1.5 text-left hover:bg-muted', item.id === selectedId && 'bg-muted font-medium')}
              >
                {item.name}
                {sub && <span className="block text-xs text-muted-foreground">{sub(item)}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div>{children}</div>
    </div>
  );
}

function WrestlersTab({ pack, onChange }: TabProps) {
  const [selectedId, setSelectedId] = useState<string | undefined>(pack.wrestlers[0]?.id);
  const w = pack.wrestlers.find((x) => x.id === selectedId);
  const contract = w ? pack.contracts.find((c) => c.wrestlerId === w.id) : undefined;
  const promoName = (id: string) => pack.promotions.find((p) => p.id === id)?.name ?? id;
  const sorted = useMemo(() => pack.wrestlers.toSorted((a, b) => a.name.localeCompare(b.name)), [pack.wrestlers]);
  const update = (patch: Partial<Wrestler>) => w && onChange({ ...pack, wrestlers: upsert(pack.wrestlers, { ...w, ...patch }) });
  const updateContract = (patch: Partial<Omit<Contract, 'id' | 'wrestlerId'>> | null) => {
    if (!w) return;
    if (patch === null) return onChange(setContract(pack, w.id, undefined));
    const base = contract ?? { promotionId: pack.playerPromotionId, type: 'Exclusive' as const, wagePerMonth: 1000, expiresWeek: 52 };
    const { id: _i, wrestlerId: _w, ...rest } = { id: '', wrestlerId: '', ...base };
    onChange(setContract(pack, w.id, { ...rest, ...patch }));
  };

  return (
    <ListEditor
      items={sorted}
      selectedId={selectedId}
      onSelect={setSelectedId}
      addLabel="Add wrestler"
      sub={(x) => {
        const c = pack.contracts.find((k) => k.wrestlerId === x.id);
        return c ? promoName(c.promotionId) : 'Free agent';
      }}
      onAdd={() => {
        const id = nextId('w-custom', pack.wrestlers.map((x) => x.id));
        onChange({ ...pack, wrestlers: [...pack.wrestlers, blankWrestler(id)] });
        setSelectedId(id);
      }}
    >
      {!w ? (
        <p className="text-sm text-muted-foreground">Pick a wrestler.</p>
      ) : (
        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Name">
                <Input value={w.name} onChange={(e) => update({ name: e.target.value })} className="w-56" />
              </Field>
              <NumberField label="Age" value={w.age} min={16} max={70} onChange={(age) => update({ age })} />
              <Field label="Alignment">
                <NativeSelect value={w.alignment} onChange={(v) => update({ alignment: ALIGNMENTS.find((a) => a === v) ?? w.alignment })} options={ALIGNMENTS.map((a) => [a, a])} />
              </Field>
              <Field label="Push">
                <NativeSelect value={w.push} onChange={(v) => update({ push: PUSH_LEVELS.find((p) => p === v) ?? w.push })} options={PUSH_LEVELS.map((p) => [p, p])} />
              </Field>
              <Field label="Personality">
                <NativeSelect
                  value={w.personality ?? ''}
                  onChange={(v) => {
                    const personality = PERSONALITIES.find((p) => p === v);
                    const { personality: _p, ...rest } = w;
                    onChange({ ...pack, wrestlers: upsert(pack.wrestlers, personality ? { ...rest, personality } : rest) });
                  }}
                  options={[['', 'Automatic'], ...PERSONALITIES.map((p): [string, string] => [p, p])]}
                />
              </Field>
              <Field label="Gimmick">
                <Input value={w.gimmick.name} onChange={(e) => update({ gimmick: { ...w.gimmick, name: e.target.value } })} className="w-40" />
              </Field>
              <Button
                variant="ghost"
                className="ml-auto text-red-400"
                onClick={() => {
                  onChange(removeWrestler(pack, w.id));
                  setSelectedId(undefined);
                }}
              >
                <Trash2 /> Delete
              </Button>
            </div>
            <StatGroup
              title="In ring"
              values={w.inRing}
              onChange={(inRing) => update({ inRing })}
            />
            <StatGroup title="Entertainment" values={w.entertainment} onChange={(entertainment) => update({ entertainment })} />
            {/* Abilitățile extinse: valorile afișate sunt cele salvate sau cele deduse; o editare le salvează pe toate. */}
            <StatGroup title="Career" values={skillsOf(w)} onChange={(skills) => update({ skills })} />
            <NumberField label="Potential" value={potentialOf(w)} onChange={(potential) => update({ potential })} />
            <div className="flex flex-wrap gap-3">
              <NumberField label="Popularity" value={w.popularity} onChange={(popularity) => update({ popularity })} />
              <NumberField label="Momentum" value={w.momentum} onChange={(momentum) => update({ momentum })} />
              <NumberField label="Morale" value={w.morale} onChange={(morale) => update({ morale })} />
              <NumberField label="Wear" value={w.wear} onChange={(wear) => update({ wear })} />
            </div>
            <div className="space-y-2">
              <div className="text-sm font-medium">Contract</div>
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Promotion">
                  <NativeSelect
                    value={contract?.promotionId ?? ''}
                    onChange={(v) => (v === '' ? updateContract(null) : updateContract({ promotionId: v }))}
                    options={[['', 'Free agent'], ...pack.promotions.map((p): [string, string] => [p.id, p.name])]}
                  />
                </Field>
                {contract && (
                  <>
                    <Field label="Type">
                      <NativeSelect
                        value={contract.type}
                        onChange={(v) => updateContract({ type: v === 'PayPerAppearance' ? 'PayPerAppearance' : 'Exclusive' })}
                        options={[['Exclusive', 'Exclusive'], ['PayPerAppearance', 'Per appearance']]}
                      />
                    </Field>
                    <NumberField label="$ / month" value={contract.wagePerMonth} min={0} max={1_000_000} step={50} onChange={(wagePerMonth) => updateContract({ wagePerMonth })} />
                    <NumberField label="Weeks left at start" value={contract.expiresWeek} min={1} max={520} onChange={(expiresWeek) => updateContract({ expiresWeek })} />
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </ListEditor>
  );
}

function PromotionsTab({ pack, onChange }: TabProps) {
  const [selectedId, setSelectedId] = useState<string | undefined>(pack.promotions[0]?.id);
  const p = pack.promotions.find((x) => x.id === selectedId);
  const update = (patch: Partial<Promotion>) => p && onChange({ ...pack, promotions: upsert(pack.promotions, { ...p, ...patch }) });
  return (
    <ListEditor
      items={pack.promotions}
      selectedId={selectedId}
      onSelect={setSelectedId}
      addLabel="Add promotion"
      sub={(x) => (x.id === pack.playerPromotionId ? 'Player' : `Prestige ${x.prestige}`)}
      onAdd={() => {
        const id = nextId('p-custom', pack.promotions.map((x) => x.id));
        onChange({ ...pack, promotions: [...pack.promotions, blankPromotion(id)] });
        setSelectedId(id);
      }}
    >
      {!p ? (
        <p className="text-sm text-muted-foreground">Pick a promotion.</p>
      ) : (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3">
            <Field label="Name">
              <Input value={p.name} onChange={(e) => update({ name: e.target.value })} className="w-64" />
            </Field>
            <NumberField label="Money" value={p.money} min={-10_000_000} max={100_000_000} step={1000} onChange={(money) => update({ money })} />
            <NumberField label="Prestige" value={p.prestige} onChange={(prestige) => update({ prestige })} />
            <Field label="Home region">
              <NativeSelect
                value={p.region ?? 'NorthAmerica'}
                onChange={(v) => update({ region: REGION_IDS.find((r) => r === v) ?? 'NorthAmerica' })}
                options={REGION_IDS.map((r) => [r, regionName(r)])}
              />
            </Field>
            <NumberField
              label="In-ring weight %"
              value={Math.round(p.product.inRingWeight * 100)}
              onChange={(v) => update({ product: { inRingWeight: v / 100, popularityWeight: (100 - v) / 100 } })}
            />
            <Field label="Developmental of">
              <NativeSelect
                value={p.parentId ?? ''}
                onChange={(v) => {
                  const { parentId: _p, ...rest } = p;
                  onChange({ ...pack, promotions: upsert(pack.promotions, v ? { ...rest, parentId: v, money: 0 } : rest) });
                }}
                options={[['', 'Independent'], ...pack.promotions.filter((x) => x.id !== p.id && x.parentId === undefined).map((x): [string, string] => [x.id, x.name])]}
              />
            </Field>
            <Field label="AI booking style">
              <NativeSelect
                value={p.bookingStyle ?? ''}
                onChange={(v) => {
                  const style = BOOKING_STYLES.find((s) => s === v);
                  const { bookingStyle: _b, ...rest } = p;
                  onChange({ ...pack, promotions: upsert(pack.promotions, style ? { ...rest, bookingStyle: style } : rest) });
                }}
                options={[['', 'From product'], ...BOOKING_STYLES.map((s): [string, string] => [s, s])]}
              />
            </Field>
            <Button
              variant="ghost"
              className="ml-auto text-red-400"
              disabled={p.id === pack.playerPromotionId}
              onClick={() => {
                onChange(removePromotion(pack, p.id));
                setSelectedId(undefined);
              }}
            >
              <Trash2 /> Delete
            </Button>
          </CardContent>
        </Card>
      )}
    </ListEditor>
  );
}

function TitlesTab({ pack, onChange }: TabProps) {
  const [selectedId, setSelectedId] = useState<string | undefined>(pack.titles[0]?.id);
  const t = pack.titles.find((x) => x.id === selectedId);
  const update = (title: Title) => onChange({ ...pack, titles: upsert(pack.titles, title) });
  const signed = t
    ? pack.wrestlers.filter((w) => pack.contracts.some((c) => c.wrestlerId === w.id && c.promotionId === t.promotionId))
    : [];
  const holderOptions: [string, string][] = [['', 'Vacant'], ...signed.map((w): [string, string] => [w.id, w.name])];
  return (
    <ListEditor
      items={pack.titles}
      selectedId={selectedId}
      onSelect={setSelectedId}
      addLabel="Add title"
      sub={(x) => pack.promotions.find((p) => p.id === x.promotionId)?.name ?? x.promotionId}
      onAdd={() => {
        const id = nextId('t-custom', pack.titles.map((x) => x.id));
        onChange({ ...pack, titles: [...pack.titles, blankTitle(id, pack.playerPromotionId)] });
        setSelectedId(id);
      }}
    >
      {!t ? (
        <p className="text-sm text-muted-foreground">Pick a title.</p>
      ) : (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3">
            <Field label="Name">
              <Input value={t.name} onChange={(e) => update({ ...t, name: e.target.value })} className="w-64" />
            </Field>
            <Field label="Promotion">
              <NativeSelect
                value={t.promotionId}
                onChange={(v) => update(setHolders({ ...t, promotionId: v }, []))}
                options={pack.promotions.map((p) => [p.id, p.name])}
              />
            </Field>
            <Field label="Tier">
              <NativeSelect
                value={t.tier}
                onChange={(v) => update(setHolders({ ...t, tier: TITLE_TIERS.find((x) => x === v) ?? t.tier }, []))}
                options={TITLE_TIERS.map((x) => [x, x])}
              />
            </Field>
            <NumberField label="Prestige" value={t.prestige} onChange={(prestige) => update({ ...t, prestige })} />
            {(t.tier === 'Tag' ? [0, 1] : [0]).map((i) => (
              <Field key={i} label={t.tier === 'Tag' ? `Champion ${i + 1}` : 'Champion'}>
                <NativeSelect
                  value={t.holderIds[i] ?? ''}
                  onChange={(v) => {
                    const ids = [...t.holderIds];
                    ids[i] = v;
                    const holders = ids.filter((x) => x !== '');
                    update(setHolders(t, t.tier === 'Tag' && holders.length === 1 ? ids.filter(Boolean) : holders));
                  }}
                  options={holderOptions}
                />
              </Field>
            ))}
            <Button
              variant="ghost"
              className="ml-auto text-red-400"
              onClick={() => {
                onChange({ ...pack, titles: pack.titles.filter((x) => x.id !== t.id) });
                setSelectedId(undefined);
              }}
            >
              <Trash2 /> Delete
            </Button>
          </CardContent>
        </Card>
      )}
    </ListEditor>
  );
}

function TagTeamsTab({ pack, onChange }: TabProps) {
  const [selectedId, setSelectedId] = useState<string | undefined>(pack.tagTeams[0]?.id);
  const team = pack.tagTeams.find((x) => x.id === selectedId);
  const update = (t: TagTeam) => onChange({ ...pack, tagTeams: upsert(pack.tagTeams, t) });
  const members = team
    ? pack.wrestlers.filter((w) => pack.contracts.some((c) => c.wrestlerId === w.id && c.promotionId === team.promotionId))
    : [];
  const options = members.map((w): [string, string] => [w.id, w.name]);
  return (
    <ListEditor
      items={pack.tagTeams}
      selectedId={selectedId}
      onSelect={setSelectedId}
      addLabel="Add tag team"
      sub={(x) => pack.promotions.find((p) => p.id === x.promotionId)?.name ?? x.promotionId}
      onAdd={() => {
        const roster = pack.contracts.filter((c) => c.promotionId === pack.playerPromotionId).map((c) => c.wrestlerId);
        const [a, b] = roster;
        if (a === undefined || b === undefined) return;
        const id = nextId('tt-custom', pack.tagTeams.map((x) => x.id));
        onChange({ ...pack, tagTeams: [...pack.tagTeams, blankTagTeam(id, pack.playerPromotionId, [a, b])] });
        setSelectedId(id);
      }}
    >
      {!team ? (
        <p className="text-sm text-muted-foreground">Pick a tag team.</p>
      ) : (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3">
            <Field label="Name">
              <Input value={team.name} onChange={(e) => update({ ...team, name: e.target.value })} className="w-56" />
            </Field>
            <Field label="Promotion">
              <NativeSelect value={team.promotionId} onChange={(v) => update({ ...team, promotionId: v })} options={pack.promotions.map((p) => [p.id, p.name])} />
            </Field>
            {([0, 1] as const).map((i) => (
              <Field key={i} label={`Member ${i + 1}`}>
                <NativeSelect
                  value={team.wrestlerIds[i]}
                  onChange={(v) => {
                    const ids: [string, string] = [...team.wrestlerIds];
                    ids[i] = v;
                    update({ ...team, wrestlerIds: ids });
                  }}
                  options={options.some(([id]) => id === team.wrestlerIds[i]) ? options : [[team.wrestlerIds[i], team.wrestlerIds[i]], ...options]}
                />
              </Field>
            ))}
            <Button
              variant="ghost"
              className="ml-auto text-red-400"
              onClick={() => {
                onChange({ ...pack, tagTeams: pack.tagTeams.filter((x) => x.id !== team.id) });
                setSelectedId(undefined);
              }}
            >
              <Trash2 /> Delete
            </Button>
          </CardContent>
        </Card>
      )}
    </ListEditor>
  );
}

/** Personalul pachetului (lipsă în pachet = cel din seed, copiat la prima modificare). */
function StaffTab({ pack, onChange }: TabProps) {
  const staff = pack.staff ?? seedStaff;
  const [selectedId, setSelectedId] = useState<string | undefined>(staff[0]?.id);
  const member = staff.find((x) => x.id === selectedId);
  const save = (list: StaffMember[]) => onChange({ ...pack, staff: list });
  const update = (m: StaffMember) => save(upsert(staff, m));
  const promotionOptions: [string, string][] = [['', 'Free agent'], ...pack.promotions.map((p): [string, string] => [p.id, p.name])];
  return (
    <ListEditor
      items={staff}
      selectedId={selectedId}
      onSelect={setSelectedId}
      addLabel="Add staff member"
      sub={(x) => `${STAFF_ROLE_LABELS[x.role]} · ${pack.promotions.find((p) => p.id === x.promotionId)?.name ?? 'free'}`}
      onAdd={() => {
        const id = nextId('st-custom', staff.map((x) => x.id));
        save([...staff, { id, name: 'New Staff', age: 35, role: 'Referee', skill: 50, respect: 50 }]);
        setSelectedId(id);
      }}
    >
      {!member ? (
        <p className="text-sm text-muted-foreground">Pick a staff member.</p>
      ) : (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3">
            <Field label="Name">
              <Input value={member.name} onChange={(e) => update({ ...member, name: e.target.value })} className="w-56" />
            </Field>
            <Field label="Role">
              <NativeSelect
                value={member.role}
                onChange={(v) => update({ ...member, role: STAFF_ROLES.find((r) => r === v) ?? member.role })}
                options={STAFF_ROLES.map((r): [string, string] => [r, STAFF_ROLE_LABELS[r]])}
              />
            </Field>
            <NumberField label="Age" value={member.age} min={16} max={90} onChange={(v) => update({ ...member, age: v })} />
            <NumberField label="Skill" value={member.skill} onChange={(v) => update({ ...member, skill: v })} />
            <NumberField label="Respect" value={member.respect} onChange={(v) => update({ ...member, respect: v })} />
            <Field label="Promotion">
              <NativeSelect
                value={member.promotionId ?? ''}
                onChange={(v) => {
                  const { promotionId: _p, wagePerMonth: _w, ...rest } = member;
                  update(v ? { ...rest, promotionId: v, wagePerMonth: staffAskingWage(member) } : rest);
                }}
                options={promotionOptions}
              />
            </Field>
            <Button
              variant="ghost"
              className="ml-auto text-red-400"
              onClick={() => {
                save(staff.filter((x) => x.id !== member.id));
                setSelectedId(undefined);
              }}
            >
              <Trash2 /> Delete
            </Button>
          </CardContent>
        </Card>
      )}
    </ListEditor>
  );
}

/** Școlile pachetului (lipsă în pachet = cele din seed). */
function SchoolsTab({ pack, onChange }: TabProps) {
  const schools = pack.schools ?? seedSchools;
  const [selectedId, setSelectedId] = useState<string | undefined>(schools[0]?.id);
  const school = schools.find((x) => x.id === selectedId);
  const save = (list: TrainingSchool[]) => onChange({ ...pack, schools: list });
  const update = (s: TrainingSchool) => save(upsert(schools, s));
  const promotionOptions: [string, string][] = [['', '—'], ...pack.promotions.map((p): [string, string] => [p.id, p.name])];
  return (
    <ListEditor
      items={schools}
      selectedId={selectedId}
      onSelect={setSelectedId}
      addLabel="Add school"
      sub={(x) => `${x.kind} · ${regionName(x.region)}`}
      onAdd={() => {
        const id = nextId('sch-custom', schools.map((x) => x.id));
        save([...schools, { id, name: 'New School', region: 'NorthAmerica', kind: 'School', facility: 2, training: 2 }]);
        setSelectedId(id);
      }}
    >
      {!school ? (
        <p className="text-sm text-muted-foreground">Pick a school.</p>
      ) : (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3">
            <Field label="Name">
              <Input value={school.name} onChange={(e) => update({ ...school, name: e.target.value })} className="w-56" />
            </Field>
            <Field label="Region">
              <NativeSelect
                value={school.region}
                onChange={(v) => update({ ...school, region: REGION_IDS.find((r) => r === v) ?? school.region })}
                options={REGION_IDS.map((r): [string, string] => [r, regionName(r)])}
              />
            </Field>
            <NumberField label="Facility (1-6)" value={school.facility} min={1} max={6} onChange={(v) => update({ ...school, facility: v })} />
            <NumberField label="Training (1-5)" value={school.training} min={1} max={5} onChange={(v) => update({ ...school, training: v })} />
            <Field label="Owned by (dojo)">
              <NativeSelect
                value={school.ownerId ?? ''}
                onChange={(v) => {
                  const { ownerId: _o, affiliateIds: _a, ...rest } = school;
                  update(v ? { ...rest, kind: 'Dojo', ownerId: v } : { ...rest, kind: 'School', ...(school.affiliateIds ? { affiliateIds: school.affiliateIds } : {}) });
                }}
                options={promotionOptions}
              />
            </Field>
            {school.kind === 'School' && (
              <Field label="Affiliate">
                <NativeSelect
                  value={school.affiliateIds?.[0] ?? ''}
                  onChange={(v) => {
                    const { affiliateIds: _a, ...rest } = school;
                    update(v ? { ...rest, affiliateIds: [v] } : rest);
                  }}
                  options={promotionOptions}
                />
              </Field>
            )}
            <Button
              variant="ghost"
              className="ml-auto text-red-400"
              onClick={() => {
                save(schools.filter((x) => x.id !== school.id));
                setSelectedId(undefined);
              }}
            >
              <Trash2 /> Delete
            </Button>
          </CardContent>
        </Card>
      )}
    </ListEditor>
  );
}

/** Relațiile dintre wrestlerii pachetului (lipsă în pachet = cele din seed dintre wrestlerii existenți). */
function RelationshipsTab({ pack, onChange }: TabProps) {
  const relationships = pack.relationships ?? cleanRelationships(seedRelationships, pack.wrestlers);
  const save = (list: Relationship[]) => onChange({ ...pack, relationships: list });
  const wrestlerOptions = pack.wrestlers.map((w): [string, string] => [w.id, w.name]).toSorted((a, b) => a[1].localeCompare(b[1]));
  const setAt = (i: number, r: Relationship) => save(relationships.map((x, j) => (j === i ? r : x)));
  return (
    <Card>
      <CardContent className="space-y-3">
        <Button
          size="sm"
          variant="outline"
          disabled={wrestlerOptions.length < 2}
          onClick={() => {
            const [a, b] = wrestlerOptions;
            if (a && b) save([...relationships, { aId: a[0], bId: b[0], type: 'Personal', level: 1 }]);
          }}
        >
          <Plus /> Add relationship
        </Button>
        {relationships.length === 0 ? (
          <p className="text-sm text-muted-foreground">No relationships yet.</p>
        ) : (
          <ul className="space-y-2">
            {relationships.map((r, i) => (
              <li key={`${i}-${r.aId}-${r.bId}`} className="flex flex-wrap items-center gap-2 text-sm">
                <NativeSelect value={r.aId} onChange={(v) => setAt(i, { ...r, aId: v })} options={wrestlerOptions} />
                <NativeSelect
                  value={r.type}
                  onChange={(v) => {
                    const type = RELATIONSHIP_TYPES.find((x) => x === v) ?? r.type;
                    const { level: _l, ...rest } = r;
                    setAt(i, type === 'Personal' ? { ...rest, type, level: r.level ?? 1 } : { ...rest, type });
                  }}
                  options={RELATIONSHIP_TYPES.map((x): [string, string] => [x, x === 'Mentor' ? 'Mentor of' : x])}
                />
                {r.type === 'Personal' && (
                  <NativeSelect
                    value={String(r.level ?? 1)}
                    onChange={(v) => setAt(i, { ...r, level: Number(v) })}
                    options={[-3, -2, -1, 1, 2, 3].map((l): [string, string] => [String(l), PERSONAL_LABELS[l] ?? String(l)])}
                  />
                )}
                <NativeSelect value={r.bId} onChange={(v) => setAt(i, { ...r, bId: v })} options={wrestlerOptions} />
                {r.aId === r.bId && <span className="text-xs text-red-400">Pick two different wrestlers</span>}
                <Button size="sm" variant="ghost" className="text-red-400" aria-label="Delete relationship" onClick={() => save(relationships.filter((_, j) => j !== i))}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function StatGroup<K extends string>({ title, values, onChange }: { title: string; values: Record<K, number>; onChange: (v: Record<K, number>) => void }) {
  return (
    <div className="space-y-1">
      <div className="text-sm font-medium">{title}</div>
      <div className="flex flex-wrap gap-3">
        {(Object.keys(values) as K[]).map((k) => (
          <NumberField key={k} label={k} value={values[k]} onChange={(v) => onChange({ ...values, [k]: v })} />
        ))}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="space-y-1">
      <div className="text-xs text-muted-foreground capitalize">{label}</div>
      {children}
    </label>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <Field label={label}>
      <Input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const n = e.target.valueAsNumber;
          if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
        }}
        className="w-24"
      />
    </Field>
  );
}

function NativeSelect({
  value,
  onChange,
  options,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  options: readonly (readonly [string, string])[];
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 rounded-lg border bg-background px-2 text-sm disabled:opacity-50"
    >
      {options.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
}

function PackChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('rounded-md border px-2.5 py-1 text-sm', active ? 'border-primary bg-primary/10 font-medium' : 'hover:bg-muted')}
    >
      {children}
    </button>
  );
}
