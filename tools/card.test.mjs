import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { createCard } from './card.mjs'

/** The operations of a card that draws [ops], with what else the block has in [block]. */
const draw = (ops, { block = {}, ...input } = {}) =>
  createCard({ type: 'vector', view_box: [100, 100], ...block, ops }).frame(input)

describe('drawing', () => {
  test('plain operations come out as written, with colors as CSS and the defaults filled in', () => {
    assert.deepEqual(
      draw([
        { type: 'rect', x: 1, y: 2, w: 3, h: 4, r: 5, fill: '#ff8000' },
        { type: 'circle', cx: 1, cy: 2, r: 3, stroke: 'rgba(0, 0, 0, .5)' },
        { type: 'text', x: 1, y: 2, text: 'A', fill: 'white' },
      ]),
      [
        { type: 'rect', x: 1, y: 2, w: 3, h: 4, r: 5, fill: 'rgba(255, 128, 0, 1)' },
        { type: 'circle', cx: 1, cy: 2, r: 3, stroke: 'rgba(0, 0, 0, 0.5)', width: 1, cap: 'round' },
        { type: 'text', x: 1, y: 2, text: 'A', fill: 'rgba(255, 255, 255, 1)', size: 14, weight: 400, align: 'start', baseline: 'top' },
      ],
    )
  })

  test('what Kiosk Satellite would silently leave out is an error', () => {
    assert.throws(() => draw([{ type: 'star', cx: 1 }]), /unknown operation "star"/)
    assert.throws(() => draw([{ type: 'circle', cx: 1, cy: 1, r: 1, colour: 'red' }]), /unknown key "colour"/)
    assert.throws(() => draw([{ type: 'circle', cx: 1, cy: 1, r: 1, fill: 'redish' }]), /"redish" is no color/)
    assert.throws(() => draw([{ type: 'circle', cx: 1, r: 1 }]), /circle needs a number for "cy"/)
    assert.throws(() => draw([], { block: { chanels: {} } }), /unknown key "chanels"/)
  })

  test('an operation that is not visible or has no opacity is left out', () => {
    const dot = { type: 'circle', cx: 1, cy: 1, r: 1 }
    assert.deepEqual(draw([{ ...dot, visible: false }, { ...dot, opacity: 0 }]), [])
    assert.equal(draw([{ ...dot, opacity: 0.5 }])[0].opacity, 0.5)
  })
})

describe('expressions', () => {
  /** What [expression] gives as text, with [config] to read from. */
  const text = (expression, config = {}) =>
    draw([{ type: 'text', x: 0, y: 0, text: expression }], { config })[0].text
  const config = {
    brightness: 204, step: 0.5, label: 'Lights', state: 'on', items: ['Home', 'Away'],
    doors: [
      { label: 'Front', contact: 'on', lock: 'unlocked', watts: 2 },
      { label: 'Garage', contact: 'off', lock: 'unlocked', watts: 3.5 },
      { label: 'Porch', contact: 'off', lock: 'locked' },
    ],
  }

  // The cases and their results are those of Kiosk Satellite's template_expr_test.dart.
  for (const [expression, result] of [
    ['on', 'on'],
    ['=config.state', 'on'],
    ["=round(config.brightness / 2.55) + '%'", '80%'],
    ['=config.step * 2 + 1', '2'],
    ["=config.label + ' on'", 'Lights on'],
    ['=config.items[1]', 'Away'],
    ['=config.items.length', '2'],
    ['=config.missing.deeper', ''],
    ['=(1 + 2) * 3', '9'],
    ['=-config.brightness', '-204'],
    ['=10 % 4', '2'],
    ['=1 / 0', ''],
    ["=config.state == 'on' ? 'lit' : 'dark'", 'lit'],
    ["=config.state != 'on'", 'false'],
    ['=config.brightness > 100 && config.step < 1', 'true'],
    ['=!config.missing', 'true'],
    ["=config.missing ?? 'none'", 'none'],
    ["='204' == config.brightness", 'true'],
    ['=2 < 10', 'true'],
    ["='a' < 'b'", 'true'],
    ['=clamp(150, 0, 100)', '100'],
    ['=round(2.345, 2)', '2.35'],
    ['=max(3, 9, 4)', '9'],
    ["=contains(['a', 'b'], 'b')", 'true'],
    ["=slice('kitchen', 0, 3)", 'kit'],
    ['=len(slice([1, 2, 3, 4, 5], -2))', '2'],
    ['=len(slice([1, 2, 3], 2, 1))', '0'],
    // From the documentation and the source: text off and an empty list are false, and % never goes below 0.
    ["='off' ? 1 : 2", '2'],
    ['=[] ? 1 : 2', '2'],
    ['=-1 % 4', '3'],
    ['=sqrt(16) + min(2, 3)', '6'],
    ['=max(3, config.missing)', '3'],
    ["=upper('ab') + lower('CD')", 'ABcd'],
    ["=count(config.doors, d => d.contact == 'on')", '1'],
    ["=len(filter(config.doors, d => d.lock == 'unlocked'))", '2'],
    ["=map(filter(config.doors, d => d.lock == 'unlocked'), d => d.label)[1]", 'Garage'],
    ['=sum(config.doors, d => d.watts)', '5.5'],
    ['=count(config.doors, a => count(config.doors, b => b.label != a.label && b.lock == a.lock))', '2'],
    ['=count([1, 0, 2, null])', '2'],
    ['=sum([1, 2, "3"])', '6'],
    ['=count(config.missing, d => d.x)', '0'],
  ]) {
    test(`${expression} is "${result}"`, () => assert.equal(text(expression, config), result))
  }

  test('colors can be dimmed and blended', () => {
    const fill = (expression) =>
      draw([{ type: 'circle', cx: 0, cy: 0, r: 1, fill: expression }], { config: { color: '#ff0000' } })[0].fill
    assert.equal(fill('=alpha(config.color, 0.35)'), 'rgba(255, 0, 0, 0.35)')
    assert.equal(fill("=mix('#000000', '#ffffff', 0.2)"), 'rgba(51, 51, 51, 1)')
    assert.equal(fill("=config.missing ?? 'black'"), 'rgba(0, 0, 0, 1)')
  })

  test('what Kiosk Satellite would quietly read as null is an error', () => {
    for (const [expression, error] of [
      ['=1 +', /Ends too soon/],
      ["='open", /Unclosed string/],
      ['=a b', /Unexpected "b"/],
      ['=config.x ?? {}', /Unexpected "\{"/],
      ['=unknown(1)', /unknown function "unknown"/],
      ['=confg.label', /unknown name "confg"/],
      ['=d => d.x', /Unexpected "=>"/],
      ['=count([1], 1 => 2)', /Expected "\)"/],
      ["=slice('🎵', 0, 1)", /half a letter/],
    ]) {
      assert.throws(() => text(expression), error)
    }
  })
})

describe('structure', () => {
  test('let names values once, each able to read those before it', () => {
    const block = { let: { half: '=config.size / 2', quarter: '=half / 2' } }
    const [dot] = draw([{ type: 'circle', cx: '=half', cy: '=quarter', r: 1 }], { block, config: { size: 40 } })
    assert.deepEqual([dot.cx, dot.cy], [20, 10])
  })

  test('a group passes on how it is moved, turned and clipped', () => {
    const ops = [{ type: 'circle', cx: 1, cy: 1, r: '=config.r' }]
    assert.deepEqual(
      draw(
        [{ type: 'group', translate: '=[config.r, 2]', rotate: '=config.r * 2', origin: [5, 6], clip: { x: 0, y: 0, w: 9, h: 8, r: 2 }, ops }],
        { config: { r: 3 } },
      ),
      [
        {
          type: 'group', translate: [3, 2], rotate: 6, scale: 1, origin: [5, 6], clip: { x: 0, y: 0, w: 9, h: 8, r: 2 },
          ops: [{ type: 'circle', cx: 1, cy: 1, r: 3 }],
        },
      ],
    )
  })

  test('a repeat draws its operations once per item', () => {
    const ops = [{ type: 'circle', cx: '=dot[0]', cy: '=index', r: '=dot[1]' }]
    const dots = draw([{ type: 'repeat', items: '=[[10, config.r], [20, 2]]', as: 'dot', ops }], { config: { r: 7 } })
    assert.deepEqual(dots.map(({ cx, cy, r }) => [cx, cy, r]), [[10, 0, 7], [20, 1, 2]])
  })

  test('a gradient has its colors worked out', () => {
    const fill = { gradient: { type: 'linear', colors: ['=config.top', 'black'], x1: 0, y1: 0, x2: 0, y2: 9 } }
    assert.deepEqual(draw([{ type: 'circle', cx: 0, cy: 0, r: 1, fill }], { config: { top: '#fff' } })[0].fill, {
      gradient: { type: 'linear', colors: ['rgba(255, 255, 255, 1)', 'rgba(0, 0, 0, 1)'], x1: 0, y1: 0, x2: 0, y2: 9 },
    })
  })

  test('a gradient of more than two colors needs its stops', () => {
    const circle = (more) => {
      const gradient = { type: 'linear', colors: ['red', 'white', 'black'], x1: 0, y1: 0, x2: 0, y2: 9, ...more }
      return [{ type: 'circle', cx: 0, cy: 0, r: 1, fill: { gradient } }]
    }
    assert.throws(() => draw(circle({})), /exactly two colors/)
    assert.throws(() => draw(circle({ stops: [0, 1] })), /a stop for each color/)
    assert.deepEqual(draw(circle({ stops: [0, 0.5, 1] }))[0].fill.gradient.stops, [0, 0.5, 1])
  })

  test('an expression where Kiosk Satellite takes only plain values is an error', () => {
    const ops = []
    assert.throws(() => draw([{ type: 'group', translate: ['=1', 2], ops }]), /plain numbers/)
    assert.throws(() => draw([{ type: 'group', clip: { x: '=1', y: 0, w: 1, h: 1 }, ops }]), /plain numbers/)
    assert.throws(() => draw([{ type: 'repeat', items: ['=1'], ops }]), /not worked out/)
  })
})

/** A loaded track that plays, as a player that takes every command reports it. */
const TRACK = { active: true, playing: true, title: 'Title', artist: 'Artist', position: 50, duration: 200, commands: [], library: true }

describe('the player', () => {
  const read = (expression, player) => draw([{ type: 'text', x: 0, y: 0, text: expression }], { player })[0].text

  test('a loaded track reads as the documentation says', () => {
    assert.equal(read('=player.state', TRACK), 'playing')
    assert.equal(read('=player.state', { ...TRACK, playing: false }), 'paused')
    assert.equal(read('=player.progress', TRACK), '0.25')
  })

  test('a track without a length has no progress', () => {
    assert.equal(read("=player.progress ?? 'none'", { ...TRACK, duration: 0 }), 'none')
    assert.equal(read("=player.duration ?? 'none'", { ...TRACK, duration: 0 }), 'none')
  })

  test('idle leaves only the library', () => {
    const idle = { active: false, library: true }
    assert.equal(read('=player.state', idle), 'idle')
    assert.equal(read("=player.progress ?? player.title ?? 'none'", idle), 'none')
    assert.equal(read('=player.library', idle), 'true')
    assert.equal(read('=len(player.commands)', idle), '0')
  })

  test('a field the player does not have is an error', () => {
    assert.throws(() => read('=player.tittle', TRACK), /unknown name "player.tittle"/)
  })
})

describe('channels', () => {
  /** A card with one channel, as a function of the time and the player that gives the channel's value. */
  const channel = (spec) => {
    const ops = [{ type: 'circle', cx: '=anim.value', cy: 0, r: 1 }]
    const card = createCard({ type: 'vector', view_box: [1, 1], channels: { value: spec }, ops })
    return (time, player = {}) => card.frame({ time, player: { ...TRACK, ...player } })[0].cx
  }

  test('a loop runs while it may, holds still where it stopped and goes on from there', () => {
    const at = channel({ from: 0, to: 360, period: 1000, while: '=player.playing' })
    assert.equal(at(0), 0)
    assert.equal(at(250), 90)
    assert.equal(at(500, { playing: false }), 180)
    assert.equal(at(9000, { playing: false }), 180)
    assert.equal(at(10000), 180)
    assert.equal(at(10250), 270)
    assert.equal(at(10500), 0)
  })

  test('a follow starts at its value, then eases out to each new one', () => {
    const at = channel({ follow: '=player.position', duration: 1000 })
    assert.equal(at(0, { position: 100 }), 100)
    assert.equal(at(5000, { position: 0 }), 100)
    // Ease-out cubic is at 1 - 0.5^3 half way.
    assert.ok(Math.abs(at(5500, { position: 0 }) - 12.5) < 0.1)
    assert.equal(at(6000, { position: 0 }), 0)
  })

  test('a channel that is not there, or reads another one, is an error', () => {
    assert.throws(() => draw([{ type: 'circle', cx: '=anim.spin', cy: 0, r: 1 }]), /unknown name "anim.spin"/)
    assert.throws(() => channel({ period: 10, while: '=anim.value > 1' })(0), /unknown name "anim"/)
    assert.throws(() => channel({ period: '=1000' })(0), /plain numbers/)
    assert.throws(() => channel({ follow: 1, whlie: 1 })(0), /unknown key "whlie"/)
  })
})

describe('touch', () => {
  const hit = (place, tap) => ({ type: 'hit', ...place, tap })

  test('a tap gives the action of the topmost place under it, worked out', () => {
    const card = createCard({
      type: 'vector',
      view_box: [100, 100],
      ops: [
        hit({ x: 0, y: 0, w: 50, h: 50 }, { action: 'player', command: 'now_playing' }),
        hit({ cx: 20, cy: 20, r: 10 }, { action: 'player', command: "=player.playing ? 'pause' : 'play'" }),
        { ...hit({ x: 60, y: 60, w: 9, h: 9 }, { action: 'none' }), visible: '=player.active' },
      ],
    })
    card.frame({ player: TRACK })
    assert.deepEqual(card.tap(5, 5), { action: 'player', command: 'now_playing' })
    assert.deepEqual(card.tap(20, 20), { action: 'player', command: 'pause' })
    assert.equal(card.tap(55, 55), null)
    card.frame({ player: { active: false } })
    assert.equal(card.tap(65, 65), null)
  })

  test('a place to touch inside a group is an error, as tap() does not follow the group', () => {
    const ops = [hit({ cx: 1, cy: 2, r: 3 }, { action: 'none' })]
    assert.throws(() => draw([{ type: 'group', ops }]), /outside of groups/)
  })

  test('the places to touch are among the operations', () => {
    assert.deepEqual(draw([hit({ cx: 1, cy: 2, r: 3 }, { action: 'none' })]), [
      { type: 'hit', cx: 1, cy: 2, r: 3, tap: { action: 'none' } },
    ])
  })
})
