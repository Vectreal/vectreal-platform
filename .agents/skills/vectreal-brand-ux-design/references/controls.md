# Controls

Owner of: how an interactive control is put together. That covers what a press
lands on, where its parts sit, how it shows its state, and which existing
control to build from. How its surface looks (the `ds-*` rungs) is
[elevation.md](elevation.md)'s, and the 44 px tap target is
[tokens.md](tokens.md)'s.

Moritz's design language, close to Apple's controls, in his words:

> "the whole control is the target, and state shows through background
> variations, as the inputs and toggles already do." (20 Dec 2026, on the
> Publisher's list rows)

> "these items should be full width in that sidebar, with the checkbox being
> part of that item and not a separately floating thing next to it." (19 Dec
> 2026)

## The rules

1. **The whole control is the target.** A press anywhere on a control's
   surface does its main action. No dead gaps, and no area that only looks
   pressable.
2. **Everything a control holds sits inside its surface.** A handle, swatch,
   switch or button belonging to a control lives on that control's surface,
   never beside it in a column of its own.
3. **One main action per surface.** A secondary control inside it (a switch,
   Delete) is its own target and its own focus stop, laid over the main one.
   It never sits inside the main button's element.
4. **State is the surface's fill.**
   - Rest is the control's resting tint (`ds-field-interactive` or
     `ds-field`).
   - Hover on a `ds-field-interactive` surface lifts its tint one step.
   - On, chosen or current fills with `--foreground`, and the content inverts.
   - Disabled is the same surface at half opacity.
   - Navigation rows (nav links, drawer rows) are not controls in this sense:
     their current state is `ds-ghost-interactive`'s, in
     [elevation.md](elevation.md).
5. **Never state by a glyph alone, never by hue.** A tick or badge may repeat
   the state, but the fill carries it. A state the fill can't show yet is a
   question for Moritz, not a new glyph.
6. **One kind of thing, one control.** Lists of different things share one
   item, with capabilities switched on, not a variant per list. Moritz again:
   "I don't think we should build it over and over again for each list of
   things that we have in the publisher."

## Do and don't

```
Don't   ⋮⋮ [ Label            summary ] (●  )      handle and switch outside the surface
Don't   [ ⋮⋮ ◎ | Label | · · · (●  ) ]             only the label opens it; the gaps are dead
Don't   [ ◎✓ Label                     ]           selected shown by the tick alone

Do      [ ⋮⋮ ◎  Label        summary  (●  )  › ]   one surface; a press anywhere opens it
Do      [■■■■■■■■ Label        summary ■■■■■■■■]   on: the whole surface fills, content inverts
```

## Reuse first

Before building a control, extend one of these. A new control names the
closest one and why it can't be extended, and that reason goes to Moritz
before any code.

| Control | File | For | Story |
| --- | --- | --- | --- |
| `Toggle` | `shared/components/src/ui/toggle.tsx` | On and off. `tile` is the Control Center shape, `row` a sentence beside a switch, `switch` the switch alone inside a row that does something else | `toggle.stories.tsx` |
| `ToggleGroup` | `shared/components/src/ui/toggle-group.tsx` | One of two or three short choices: one track, the chosen segment filled | `toggle-group.stories.tsx` |
| `ChoiceList` | `shared/components/src/ui/choice-list.tsx` | One of several choices that each need a sentence; the whole row is the button | `choice-list.stories.tsx` |
| `Slider` | `shared/components/src/ui/slider.tsx` | A value on a range: the fill rises through the track, the label inside it inverts | `slider.stories.tsx` |
| `Input`, `Textarea`, `Select` | `shared/components/src/ui/` | Typed values: the field is its surface, no drawn box | `Input` in `material.stories.tsx`; the others none yet |
| `ThumbnailGrid` | `publisher/sidebars/thumbnail-grid.tsx` | A choice between looks, each shown as a picture. An exception to rule 4: it rests on `ds-ghost-interactive` and shows the chosen one on its label, not the whole tile. Whether that stays is Moritz's call | `thumbnail-grid.stories.tsx` |
| `ListItem`, `List` | `publisher/sidebars/list-item.tsx` | An item in a Publisher list that opens its own view. The whole plate is its button; a handle, swatch checkbox, sequence number, switch and one action are capabilities switched on per item. Selected is the plate at 16% (`ds-field-interactive[data-selected]`), current the full foreground fill | `list-item.stories.tsx` |
| `PanelRowButton` | `publisher/sidebars/panel-row-button.tsx` | One full-width row that leads to another view | none yet |
| `SidebarSection`, `SettingGroup` | `publisher/sidebars/sidebar-section.tsx` | A titled section, and a labeled group of controls, in a Publisher panel | `SettingGroup` in `lighting-globe.stories.tsx` |


## In-house beats external

When an in-house control and an outside product (Gmail, Google Photos, Figma,
an Apple framework) would do it differently, the in-house control wins. Outside
products answer only what no control above answers. A departure from these
rules or this table is Moritz's call, shown to him in a story or with local
steps, before code.

## Stories

A shared control's story shows every capability against every state, in both
themes. A PR that puts something new into one of its slots, such as a switch,
a badge or another button, adds it to that matrix. `tests/story-coverage.spec.ts`
fails when a shared component has no story at all. Whether the matrix is
complete is a review question.

## Where this is checked

- **The plan:** a `## Design check` section, enforced by
  `.agents/hooks/skills-plan-gate.mjs`. It has one line per new or changed
  control, naming the control above it follows, quoting the owner's words it
  implements, and marking any departure `-> Moritz`. It may be the single line
  `none: no visible change` instead. When it isn't `none`, the gate also wants
  this skill read.
- **The survey and the approval:** `vectreal-session`, Questions.
- **The review:** the reviewer brief for a UI PR checks the diff against this
  file, not against the plan's wording (`vectreal-iterative-delivery`).

```claims
present  shared/components/src/ui/toggle.tsx                                   data-[state=checked]:bg-foreground data-[state=checked]:text-background
present  shared/components/src/ui/choice-list.tsx                              data-[state=checked]:bg-foreground data-[state=checked]:text-background
present  shared/components/src/ui/toggle-group.tsx                             data-[state=on]:bg-foreground
present  shared/components/src/ui/slider.tsx                                   ds-field-interactive
present  shared/components/src/ui/input.tsx                                    ds-field
present  apps/vectreal-platform/app/components/publisher/sidebars/thumbnail-grid.tsx  aria-pressed
present  apps/vectreal-platform/app/components/publisher/sidebars/panel-row-button.tsx  ds-field-interactive
exists   apps/vectreal-platform/app/components/publisher/sidebars/sidebar-section.tsx
present  apps/vectreal-platform/app/components/publisher/sidebars/list-item.tsx  data-list-item-open
present  shared/components/src/styles/globals.css                              .ds-field-interactive[data-selected]
exists   apps/vectreal-platform/app/components/publisher/sidebars/list-item.stories.tsx
exists   shared/components/src/ui/toggle.stories.tsx
exists   shared/components/src/ui/toggle-group.stories.tsx
exists   shared/components/src/ui/choice-list.stories.tsx
exists   shared/components/src/ui/slider.stories.tsx
exists   shared/components/src/ui/material.stories.tsx
present  apps/vectreal-platform/app/components/publisher/sidebars/compose-sidebar/lighting-settings/lighting-globe.stories.tsx  import { SettingGroup } from '../../sidebar-section'
present  apps/vectreal-platform/app/components/publisher/sidebars/thumbnail-grid.tsx  ds-ghost-interactive
present  .agents/hooks/skills-invoked.mjs                                       export function planDesignCheck
present  .agents/hooks/skills-plan-gate.mjs                                     planDesignCheck
exists   apps/vectreal-platform/tests/story-coverage.spec.ts
```
