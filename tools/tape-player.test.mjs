/** What the Tape Player card does, seen through the operations and taps of its template. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'

import { createCard } from './card.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const [cardEntry] = JSON.parse(read('kiosk-satellite-plugin.json')).dashboard.cards
const templateText = read(`assets/${cardEntry.template}`)
const template = JSON.parse(templateText)

/** What the settings read as while nobody has changed them. */
const DEFAULTS = Object.fromEntries(cardEntry.settings.map((setting) => [setting.key, setting.default]))
const TRACK = { active: true, playing: true, title: 'Title', artist: 'Artist', position: 20, duration: 200, commands: [], library: true }
const IDLE = { active: false, library: true }

/** A card and its frames: each call gives the frame at [time] with [player] and [config] changed as named. */
function tape() {
  const card = createCard(template)
  const frame = (player = {}, { time = 0, config = {} } = {}) =>
    card.frame({ time, player: player === IDLE ? IDLE : { ...TRACK, ...player }, config: { ...DEFAULTS, ...config } })
  return { card, frame }
}

/** The buttons from left to right: what each one runs and where its middle is. */
function buttons(card) {
  const found = new Map()
  for (let x = 0; x <= 440; x++) {
    const action = card.tap(x, 245)
    if (!action) continue
    const name = action.command ?? action.navigation_path
    found.set(name, [...(found.get(name) ?? []), x])
  }
  return Object.fromEntries([...found].map(([name, xs]) => [name, (xs[0] + xs.at(-1)) / 2]))
}

test('the template reads every setting of the manifest and no other', () => {
  const used = new Set([...templateText.matchAll(/\bconfig\.(\w+)/g)].map(([, key]) => key))
  assert.deepEqual([...used].sort(), Object.keys(DEFAULTS).sort())
})

describe('buttons', () => {
  test('a player that does not say what it takes gets every button', () => {
    const { card, frame } = tape()
    frame()
    assert.deepEqual(Object.keys(buttons(card)), ['previous', 'pause', 'next', 'ks://music-library'])
    frame({ playing: false })
    assert.deepEqual(Object.keys(buttons(card)), ['previous', 'play', 'next', 'ks://music-library'])
  })

  test('each button runs its action', () => {
    const { card, frame } = tape()
    frame()
    const at = buttons(card)
    assert.deepEqual(card.tap(at.previous, 245), { action: 'player', command: 'previous' })
    assert.deepEqual(card.tap(at.pause, 245), { action: 'player', command: 'pause' })
    assert.deepEqual(card.tap(at.next, 245), { action: 'player', command: 'next' })
    assert.deepEqual(card.tap(at['ks://music-library'], 245), { action: 'navigate', navigation_path: 'ks://music-library' })
  })

  /** How strongly each button's symbol is drawn, from left to right. */
  const strengths = (ops) =>
    ops
      .filter((op) => op.type === 'group' && op.translate[1] === 245)
      .map((group) => Number(/, ([\d.]+)\)$/.exec(group.ops[0].fill)[1]))

  test('a command the player does not take is dimmed and does nothing', () => {
    const { card, frame } = tape()
    const ops = frame({ commands: ['pause', 'volume'] })
    assert.deepEqual(Object.keys(buttons(card)), ['pause', 'ks://music-library'])
    assert.deepEqual(strengths(ops), [0.35, 1, 0.35, 1])
    // A player that can pause but not resume: the button goes by what it would do now.
    assert.deepEqual(strengths(frame({ commands: ['pause'], playing: false })), [0.35, 0.35, 0.35, 1])
  })

  test('idle leaves only the library', () => {
    const { card, frame } = tape()
    assert.deepEqual(strengths(frame(IDLE)), [0.35, 0.35, 0.35, 1])
    assert.deepEqual(Object.keys(buttons(card)), ['ks://music-library'])
  })

  test('without the library, switched off or unavailable, the other three move to the center', () => {
    const { card, frame } = tape()
    const spread = () => Object.values(buttons(card))
    frame()
    const [first, , , last] = spread()
    const center = (first + last) / 2
    for (const without of [() => frame({ library: false }), () => frame({}, { config: { show_library: false } })]) {
      assert.deepEqual(strengths(without()), [1, 1, 1])
      const [left, middle, right] = spread()
      assert.equal(spread().length, 3)
      assert.ok(Math.abs(middle - center) <= 1)
      assert.ok(Math.abs((left + right) / 2 - center) <= 1)
    }
  })

  test('a tap on the label opens Now Playing while a track is loaded', () => {
    const { card, frame } = tape()
    frame({ playing: false })
    assert.deepEqual(card.tap(220, 50), { action: 'player', command: 'now_playing' })
    frame(IDLE)
    assert.equal(card.tap(220, 50), null)
  })
})

/** Every operation, those inside groups too. */
const flat = (ops) => ops.flatMap((op) => [op, ...flat(op.ops ?? [])])

describe('the label', () => {
  /** What is written on the label above the band. */
  const written = (ops) => flat(ops).filter((op) => op.type === 'text' && op.y < 84)
  const words = (ops) => written(ops).map((op) => op.text).filter(Boolean)

  test('shows title and artist', () => {
    const { frame } = tape()
    assert.deepEqual(words(frame()), ['Title', 'Artist'])
    assert.deepEqual(words(frame({ artist: null, playing: false })), ['Title'])
  })

  test('is blank when idle', () => {
    const { frame } = tape()
    assert.deepEqual(words(frame(IDLE)), [])
  })

  test('long text gets smaller, then is cut with an ellipsis', () => {
    const { frame } = tape()
    const title = (length) => written(frame({ title: 'x'.repeat(length) }))[0]
    const short = title(20)
    const long = title(34)
    const longer = title(200)
    assert.equal(long.text.length, 34)
    assert.ok(long.size < short.size)
    assert.match(longer.text, /^x+…$/)
    // Average letters are half as wide as they are high. The label has room for about 375.
    for (const { text, size } of [short, long, longer]) assert.ok(text.length * size * 0.55 < 375)
    assert.match(written(frame({ artist: 'y'.repeat(200) }))[1].text, /^y+…$/)
  })

  test('wide letters get the room they need', () => {
    const { frame } = tape()
    const title = (text) => written(frame({ title: text }))[0]
    // Japanese letters are as wide as they are high.
    const japanese = title('夜'.repeat(28))
    assert.match(japanese.text, /^夜+…$/)
    assert.ok(japanese.text.length * japanese.size <= 373)
    assert.ok(japanese.text.length * japanese.size > 300, 'uses the room there is')
    assert.equal(title('夜'.repeat(15)).text, '夜'.repeat(15))
    // Capitals of a bold sans-serif are about 0.7 wide.
    const capitals = title('ABCDEFGHNOPQRSTUVXYZ'.repeat(3))
    assert.match(capitals.text, /…$/)
    assert.ok(capitals.text.length * capitals.size * 0.7 <= 373)
  })

  /** About how wide [text] is at [size], for texts of only these letters. */
  const width = (text, size) => {
    const widths = { W: 0.92, 夜: 1, i: 0.34, '…': 0.7 }
    return [...text].reduce((total, letter) => total + widths[letter], 0) * size
  }
  /** The texts start 38 from the left, and the label cuts them off at 407. */
  const ROOM = 369

  test('a cut goes by the letters that stay, not by those that are left out', () => {
    const { frame } = tape()
    for (const text of ['W'.repeat(20) + 'i'.repeat(40), '夜'.repeat(15) + 'i'.repeat(50), 'i'.repeat(20) + 'W'.repeat(40)]) {
      for (const { text: shown, size } of written(frame({ title: text, artist: text }))) {
        assert.match(shown, /…$/)
        assert.ok(text.startsWith(shown.slice(0, -1)))
        const wide = width(shown, size)
        assert.ok(wide <= ROOM && wide > ROOM - 25, `${shown} is ${wide} wide`)
      }
    }
  })

  test('many narrow letters are sized by all of them, and cut only where they do not fit', () => {
    const { frame } = tape()
    for (let length = 55; length <= 100; length++) {
      const text = 'i'.repeat(length)
      written(frame({ title: text, artist: text })).forEach(({ text: shown, size }, line) => {
        assert.ok(width(shown, size) <= ROOM, `${length} letters are ${width(shown, size)} wide`)
        // 16 and 13 are the smallest sizes of title and artist.
        if (width(text, [16, 13][line]) <= 360) assert.equal(shown, text)
        else if (shown !== text) assert.match(shown, /^i+…$/)
      })
    }
  })

  test('a cut never splits an emoji', () => {
    const { frame } = tape()
    for (let before = 0; before < 60; before++) {
      const text = 'x'.repeat(before) + '🎵'.repeat(40)
      for (const { text: shown } of written(frame({ title: text, artist: text }))) {
        assert.ok(shown.isWellFormed(), `${before} letters before the emoji`)
      }
    }
  })

  test('wears the label color on the band, the arrow and the C', () => {
    const { frame } = tape()
    const colored = (config) =>
      flat(frame({}, { config })).filter((op) => op.fill === 'rgba(0, 128, 255, 1)').map((op) => op.text ?? op.type)
    assert.deepEqual(colored({ label_color: '#0080ff' }), ['path', 'path', 'C'])
    assert.deepEqual(colored({}), [])
  })
})

describe('the reels', () => {
  const SUPPLY = 127
  const TAKE_UP = 313
  /** A reel with its pack: the group that turns. */
  const turning = (ops, reel) => ops.find((op) => op.type === 'group' && op.origin[0] === reel && op.origin[1] === 126)
  const angle = (ops, reel) => turning(ops, reel).rotate
  /** The rings of a reel and its pack, from the inside out. */
  const rings = (ops, reel) => turning(ops, reel).ops.filter((op) => op.type === 'circle').sort((a, b) => a.r - b.r)
  /** How far both reels turn in [ms] from [start], in degrees; below 0 is counterclockwise. */
  const turned = (frame, position, start, ms) => {
    const at = (time) => frame({ position }, { time })
    const [a, b] = [at(start), at(start + ms)]
    return [SUPPLY, TAKE_UP].map((reel) => angle(b, reel) - angle(a, reel))
  }

  test('turn counterclockwise while playing', () => {
    const { frame } = tape()
    for (const degrees of turned(frame, 100, 0, 500)) assert.ok(degrees < -30 && degrees > -180)
  })

  test('wobble a little: they turn off their middle and unevenly, and stay behind the rim', () => {
    const { frame } = tape()
    const frames = Array.from({ length: 49 }, (_, i) => frame({ position: 100 }, { time: i * 50 }))
    for (const reel of [SUPPLY, TAKE_UP]) {
      const [inner, ring, around] = rings(frames[0], reel)
      const off = Math.abs(ring.cx - reel)
      assert.ok(off >= 0.5 && off <= 1.2, `${off} off the middle`)
      // The rim around the opening is drawn over the reel, 29 from its middle and 1.6 wide. It covers the edge of the
      // reel and the edge of what is around it.
      assert.ok(inner.r < ring.r && off + ring.r + ring.width / 2 <= 29.8)
      assert.ok(around.r - around.width / 2 - off >= 28.2)
      const steps = frames.slice(1).map((ops, i) => (((angle(frames[i], reel) - angle(ops, reel)) % 360) + 360) % 360)
      const unevenness = Math.max(...steps) / Math.min(...steps)
      assert.ok(unevenness > 1.05 && unevenness < 1.2, `${unevenness} times as fast`)
    }
  })

  test('wobble together with their packs', () => {
    const { frame } = tape()
    for (const position of [0, 100, 200]) {
      const ops = frame({ position })
      for (const reel of [SUPPLY, TAKE_UP]) {
        assert.equal(new Set(rings(ops, reel).map((ring) => ring.cx)).size, 1)
        // The label reaches from 26 to 415 and hides the sides of the pack, however the reel is turned.
        const [{ cx }] = rings(ops, reel)
        const reach = pack(ops, reel) + Math.abs(cx - reel)
        assert.ok(reel - reach >= 26 && reel + reach <= 415)
      }
    }
  })

  test('hold their angle on pause and go on from there', () => {
    const { frame } = tape()
    frame({}, { time: 0 })
    const stopped = frame({ playing: false }, { time: 700 })
    const later = frame({ playing: false }, { time: 60000 })
    const resumed = frame({}, { time: 90000 })
    for (const reel of [SUPPLY, TAKE_UP]) {
      assert.equal(angle(later, reel), angle(stopped, reel))
      assert.equal(angle(resumed, reel), angle(stopped, reel))
    }
  })

  test('turn faster the less tape is on them', () => {
    // Summed over 30 seconds, because the wobble makes a single moment faster or slower.
    const speeds = (position) => {
      const { frame } = tape()
      const total = [0, 0]
      for (let time = 0; time < 30000; time += 100) {
        turned(frame, position, time, 100).forEach((degrees, i) => (total[i] += ((-degrees % 360) + 360) % 360))
      }
      return total.map((degrees) => degrees / 300)
    }
    const [supplyStart, takeUpStart] = speeds(10)
    const [supplyMiddle, takeUpMiddle] = speeds(100)
    const [supplyEnd, takeUpEnd] = speeds(190)
    assert.ok(supplyStart < supplyMiddle && supplyMiddle < supplyEnd)
    assert.ok(takeUpStart > takeUpMiddle && takeUpMiddle > takeUpEnd)
    // A real C90 takes from 1.5 seconds a turn when empty to 3.3 when full.
    for (const speed of [supplyStart, supplyEnd, takeUpStart, takeUpEnd]) {
      const seconds = 36 / speed
      assert.ok(seconds > 1.5 && seconds < 3.3, `${seconds} seconds a turn`)
    }
  })

  test('do not jump when their speed changes', () => {
    const { frame } = tape()
    // A 200 second track played through, a frame every 50 ms and the position once a second, as on the kiosk.
    let before
    for (let time = 0; time <= 199000; time += 50) {
      const ops = frame({ position: Math.floor(time / 1000) }, { time })
      const now = [SUPPLY, TAKE_UP].map((reel) => angle(ops, reel))
      before?.forEach((last, i) => {
        const step = (((last - now[i]) % 360) + 360) % 360
        assert.ok(step > 0 && step < 25, `${step} degrees in a frame at ${time} ms`)
      })
      before = now
    }
  })

  test('spin back on a new track, when nothing plays any more and when seeking back', () => {
    for (const next of [{ position: 0, playing: false }, IDLE]) {
      const { frame } = tape()
      frame({ position: 190, playing: false }, { time: 0 })
      const [start, middle, end, after] = [0, 300, 1500, 9000].map((ms) => frame(next, { time: 1000 + ms }))
      for (const reel of [SUPPLY, TAKE_UP]) {
        assert.ok(angle(middle, reel) > angle(start, reel))
        assert.ok(angle(end, reel) - angle(start, reel) > 720)
        assert.equal(angle(after, reel), angle(end, reel))
      }
    }
  })

  /** The radius of the tape on a reel: the widest ring around it. */
  const pack = (ops, reel) => Math.max(...rings(ops, reel).map((op) => op.r + op.width / 2))
  const packs = (player, time = 0, frame = tape().frame) => {
    const ops = frame(player, { time })
    return [pack(ops, SUPPLY), pack(ops, TAKE_UP)]
  }

  test('the supply pack shrinks and the take-up pack grows, with the same tape on both together', () => {
    const [start, middle, end] = [0, 100, 200].map((position) => packs({ position }))
    assert.ok(start[0] > middle[0] && middle[0] > end[0])
    assert.ok(start[1] < middle[1] && middle[1] < end[1])
    assert.ok(Math.abs(middle[0] - middle[1]) < 0.01)
    const tapeOn = ([a, b]) => a * a + b * b
    assert.ok(Math.abs(tapeOn(start) - tapeOn(middle)) < 1 && Math.abs(tapeOn(end) - tapeOn(middle)) < 1)
    assert.ok(middle[0] + middle[1] < TAKE_UP - SUPPLY, 'the packs do not touch')
  })

  test('an unknown length keeps both packs at half', () => {
    assert.deepEqual(packs({ duration: 0, position: 5000 }), packs({ position: 100 }))
  })

  test('idle is fully wound back', () => {
    assert.deepEqual(packs(IDLE), packs({ position: 0 }))
  })

  test('a new track winds the tape back over a moment', () => {
    const { frame } = tape()
    const full = packs({ position: 200 }, 0, frame)
    assert.deepEqual(packs({ position: 0 }, 10000, frame), full)
    const halfway = packs({ position: 0 }, 10300, frame)
    const done = packs({ position: 0 }, 11500, frame)
    assert.ok(halfway[0] > full[0] && halfway[0] < done[0])
    assert.deepEqual(done, packs({ position: 0 }))
  })
})
