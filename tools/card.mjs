/**
 * Works out what Kiosk Satellite draws for a dashboard card's `vector` template.
 *
 * `createCard(template).frame({player, config, time})` gives the finished drawing operations. It follows Kiosk
 * Satellite's `vector_view.dart` and `template_expr.dart`, for the part of them this card uses. Where Kiosk Satellite
 * would silently draw nothing, this is an error.
 */
export function createCard(template) {
  checkKeys(template, BLOCK_KEYS, 'the vector block')
  if (template.type !== 'vector') throw new Error('The template must be a vector block')
  const channels = new Channels(template.channels ?? {})
  let drawn = []
  return {
    /**
     * The drawing at [time] in milliseconds. `player` takes the documented fields `active`, `playing`, `title`,
     * `artist`, `position`, `duration`, `commands` and `library`. Channels remember where they stood, so ask for
     * frames in order of time.
     */
    frame({ player = {}, config = {}, time = 0 } = {}) {
      const scope = { player: playerFields(player), config }
      for (const [name, value] of Object.entries(template.let ?? {})) scope[name] = evaluate(value, scope)
      drawn = draw(template.ops, { ...scope, anim: channels.at(time, scope) })
      return drawn
    },

    /** The action a tap at [x], [y] runs on the last frame, or null where there is nothing to touch. */
    tap(x, y) {
      return drawn.findLast((op) => op.type === 'hit' && covers(op, x, y))?.tap ?? null
    },
  }
}

const BLOCK_KEYS = ['type', 'view_box', 'shell', 'let', 'channels', 'ops']

function checkKeys(object, known, where) {
  for (const key of Object.keys(object)) {
    if (!known.includes(key)) throw new Error(`unknown key "${key}" in ${where}`)
  }
}

/** [fields] as an expression reads them: a key that is not among them is a mistake, not null. */
const strict = (name, fields) =>
  new Proxy(fields, {
    getOwnPropertyDescriptor(target, key) {
      if (!Object.hasOwn(target, key)) throw new Error(`unknown name "${name}.${String(key)}"`)
      return Reflect.getOwnPropertyDescriptor(target, key)
    },
  })

/** The kiosk's player as `template_view.dart` hands it to a template. */
function playerFields({ active = false, playing, title, artist, position = 0, duration = 0, commands, library = false }) {
  const track = active
    ? {
        playing: playing === true,
        title: title || null,
        artist: artist || null,
        state: playing ? 'playing' : 'paused',
        position,
        duration: duration > 0 ? duration : null,
        progress: duration > 0 ? Math.min(Math.max(position / duration, 0), 1) : null,
        commands: commands ?? [],
      }
    : { playing: false, title: null, artist: null, state: 'idle', position: null, duration: null, progress: null, commands: [] }
  return strict('player', { active, library, ...track })
}

// ── Channels ───────────────────────────────────────────────────────

/** The values that move on their own: loops and follows, as `anim` reads them. */
class Channels {
  constructor(specs) {
    this.channels = Object.entries(specs).map(([name, spec]) => [name, 'follow' in spec ? new Follow(spec) : new Loop(spec)])
  }

  at(time, scope) {
    return strict('anim', Object.fromEntries(this.channels.map(([name, channel]) => [name, channel.at(time, scope)])))
  }
}

/** Goes from `from` to `to` every `period` while `while` holds, and holds still where it stopped. */
class Loop {
  constructor(spec) {
    checkKeys(spec, ['from', 'to', 'period', 'while'], 'a loop')
    const { from = 0, to = 1, period = 1000 } = spec
    plainNumbers([from, to, period])
    Object.assign(this, { from, to, period, spec, phase: 0, startedAt: null })
  }

  at(time, scope) {
    const running = !('while' in this.spec) || truthy(evaluate(this.spec.while, scope))
    if (running) this.startedAt ??= time
    const phase = this.startedAt === null ? this.phase : (this.phase + (time - this.startedAt) / this.period) % 1
    if (!running) Object.assign(this, { phase, startedAt: null })
    return this.from + (this.to - this.from) * phase
  }
}

/** Eases out to each new value of `follow` over `duration`. */
class Follow {
  constructor(spec) {
    checkKeys(spec, ['follow', 'duration'], 'a follow')
    const { duration = 400 } = spec
    plainNumbers([duration])
    Object.assign(this, { spec, duration, from: null, to: null, startedAt: 0 })
  }

  at(time, scope) {
    const target = toNumber(evaluate(this.spec.follow, scope))
    if (target === null) throw new Error(`${this.spec.follow} gives no number to follow`)
    if (this.to === null) Object.assign(this, { from: target, to: target })
    else if (target !== this.to) Object.assign(this, { from: this.valueAt(time), to: target, startedAt: time })
    return this.valueAt(time)
  }

  valueAt(time) {
    const left = 1 - Math.min((time - this.startedAt) / this.duration, 1)
    return this.from + (this.to - this.from) * (1 - left ** 3)
  }
}

// ── Touch ──────────────────────────────────────────────────────────

const covers = (hit, x, y) =>
  'r' in hit
    ? Math.hypot(x - hit.cx, y - hit.cy) <= hit.r
    : x >= hit.x && x < hit.x + hit.w && y >= hit.y && y < hit.y + hit.h

// ── Operations ─────────────────────────────────────────────────────

const PAINT_KEYS = ['fill', 'stroke', 'width', 'cap']

/** Each operation's numbers, the ones that may be left out with what they then are, and its other keys. */
const OPERATIONS = {
  rect: { numbers: ['x', 'y', 'w', 'h'], defaults: { r: 0 }, other: PAINT_KEYS },
  circle: { numbers: ['cx', 'cy', 'r'], other: PAINT_KEYS },
  arc: { numbers: ['cx', 'cy', 'r', 'start', 'sweep'], other: ['stroke', 'width', 'cap'] },
  line: { numbers: ['x1', 'y1', 'x2', 'y2'], other: ['stroke', 'width', 'cap'] },
  path: { numbers: [], other: ['d', ...PAINT_KEYS] },
  group: { numbers: [], defaults: { rotate: 0, scale: 1 }, other: ['translate', 'origin', 'clip', 'ops'] },
  repeat: { numbers: [], other: ['items', 'as', 'ops'] },
  text: { numbers: ['x', 'y'], defaults: { size: 14 }, other: ['text', 'weight', 'align', 'baseline', 'fill'] },
}

const WEIGHTS = { light: 300, regular: 400, medium: 500, semibold: 600, bold: 700 }

/** [ops] worked out in [scope], which holds the names their expressions read. */
function draw(ops, scope) {
  return ops.flatMap((op) => drawOne(op, scope))
}

function kindOf(op) {
  if (op.type === 'hit') return { numbers: 'r' in op ? ['cx', 'cy', 'r'] : ['x', 'y', 'w', 'h'], other: ['tap'] }
  return Object.hasOwn(OPERATIONS, op.type) ? OPERATIONS[op.type] : null
}

function drawOne(op, scope) {
  const kind = kindOf(op)
  if (!kind) throw new Error(`unknown operation "${op.type}"`)
  const { numbers, defaults = {}, other } = kind
  checkKeys(op, ['type', 'visible', 'opacity', ...numbers, ...Object.keys(defaults), ...other], `a ${op.type}`)

  const value = (key) => evaluate(op[key], scope)
  const number = (key) => {
    const x = toNumber(value(key))
    if (x === null) throw new Error(`a ${op.type} needs a number for "${key}"`)
    return x
  }
  const choice = (key, choices, fallback) => {
    const name = Object.hasOwn(op, key) ? value(key) : fallback
    if (!choices.includes(name)) throw new Error(`"${name}" is no ${key}: ${choices.join(', ')}`)
    return name
  }

  if (Object.hasOwn(op, 'visible') && !truthy(value('visible'))) return []
  const opacity = Object.hasOwn(op, 'opacity') ? Math.min(Math.max(number('opacity'), 0), 1) : 1
  if (opacity === 0) return []

  if (op.type === 'repeat') {
    const items = value('items')
    if (!Array.isArray(items)) throw new Error('a repeat needs a list of items')
    if (Array.isArray(op.items) && JSON.stringify(items).includes('"=')) throw new Error("a repeat's items in a literal list are not worked out")
    return items.flatMap((item, index) => draw(op.ops, { ...scope, [op.as ?? 'item']: item, index }))
  }

  const out = { type: op.type }
  for (const key of numbers) out[key] = number(key)
  for (const [key, fallback] of Object.entries(defaults)) out[key] = Object.hasOwn(op, key) ? number(key) : fallback
  if (opacity < 1) out.opacity = opacity

  if (op.type === 'text') {
    out.text = toText(value('text'))
    // Flutter draws nothing of a text with half an emoji in it.
    if (!out.text.isWellFormed()) throw new Error(`"${out.text}" has half a letter in it`)
    out.weight = WEIGHTS[choice('weight', Object.keys(WEIGHTS), 'regular')]
    out.align = choice('align', ['start', 'center', 'end'], 'start')
    out.baseline = choice('baseline', ['top', 'middle', 'bottom'], 'top')
  }
  if (op.type === 'hit') {
    // Worked out when the finger lifts, which is the frame on screen.
    out.tap = Object.fromEntries(Object.entries(op.tap).map(([key, v]) => [key, evaluate(v, scope)]))
  }
  if (op.type === 'group') {
    out.translate = plainNumbers(value('translate') ?? [0, 0])
    out.origin = plainNumbers(value('origin') ?? [0, 0])
    if (Object.hasOwn(op, 'clip')) {
      checkKeys(op.clip, ['x', 'y', 'w', 'h', 'r', 'cx', 'cy'], 'a clip')
      plainNumbers(Object.values(op.clip))
      out.clip = op.clip
    }
    out.ops = draw(op.ops, scope)
    if (out.ops.some(({ type }) => type === 'hit')) throw new Error('keep places to touch outside of groups')
  }
  if (op.type === 'path') out.d = toText(value('d'))
  if (Object.hasOwn(op, 'fill')) out.fill = paint(value('fill'), scope)
  if (Object.hasOwn(op, 'stroke')) {
    out.stroke = paint(value('stroke'), scope)
    out.width = Object.hasOwn(op, 'width') ? number('width') : 1
    out.cap = choice('cap', ['round', 'butt', 'square'], 'round')
  }
  return [out]
}

/** [list], whose values Kiosk Satellite reads as they are, so an expression among them would count as 0. */
function plainNumbers(list) {
  if (!list.every(Number.isFinite)) throw new Error(`${JSON.stringify(list)} must be plain numbers`)
  return list
}

/** A fill or stroke: a color, or a gradient with its colors. */
function paint(v, scope) {
  if (v === null || typeof v !== 'object' || v instanceof Color) return String(toColor(v))
  checkKeys(v, ['gradient'], 'a fill or stroke')
  const { type, colors, stops, ...place } = v.gradient
  const keys = { linear: ['x1', 'y1', 'x2', 'y2'], radial: ['cx', 'cy', 'r'] }[type]
  if (!keys) throw new Error(`"${type}" is no gradient: linear, radial`)
  checkKeys(place, keys, `a ${type} gradient`)
  plainNumbers(keys.map((key) => place[key]))
  if (stops && stops.length !== colors.length) throw new Error('a gradient needs a stop for each color')
  // Flutter throws here, and with it goes the whole drawing.
  if (!stops && colors.length !== 2) throw new Error('a gradient without stops takes exactly two colors')
  const out = { type, colors: colors.map((color) => String(toColor(evaluate(color, scope)))), ...place }
  if (stops) out.stops = plainNumbers(stops)
  return { gradient: out }
}

// ── Expressions ────────────────────────────────────────────────────

/** [raw], or what it gives in [scope] if it is an expression: text that starts with `=`. */
function evaluate(raw, scope) {
  if (typeof raw !== 'string' || !raw.startsWith('=')) return raw ?? null
  try {
    return parse(raw)(scope)
  } catch (error) {
    throw new Error(`${raw}: ${error.message}`, { cause: error })
  }
}

const parsed = new Map()

function parse(raw) {
  if (!parsed.has(raw)) parsed.set(raw, new Parser(raw.slice(1)).parse())
  return parsed.get(raw)
}

const TOKEN = /\s*(?:((?:\d*\.)?\d+(?:e[-+]?\d+)?)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|([a-z_]\w*)|(==|!=|<=|>=|=>|&&|\|\||\?\?|[-+*/%<>!?:.,()[\]]))/iy

/** The operators that take two sides, from the loosest to the tightest. */
const LEVELS = [['??'], ['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']]

/** Turns an expression into a function of the scope. */
class Parser {
  constructor(source) {
    if (source.length > 2000) throw new Error('Expression is too long')
    this.tokens = []
    let at = 0
    while (source.slice(at).trim() !== '') {
      TOKEN.lastIndex = at
      const match = TOKEN.exec(source)
      if (!match) {
        const rest = source.slice(at).trim()
        throw new Error(/^['"]/.test(rest) ? 'Unclosed string' : `Unexpected "${rest[0]}"`)
      }
      const [, number, string, name, op] = match
      if (number) this.tokens.push({ kind: 'literal', text: number, value: Number(number) })
      else if (string) this.tokens.push({ kind: 'literal', text: string, value: string.slice(1, -1).replace(/\\(.)/g, '$1') })
      else if (name) this.tokens.push({ kind: 'name', text: name })
      else this.tokens.push({ kind: 'op', text: op })
      at = TOKEN.lastIndex
    }
    this.tokens.push({ kind: 'end', text: '' })
  }

  parse() {
    const value = this.ternary()
    if (this.tokens[0].kind !== 'end') throw new Error(`Unexpected "${this.tokens[0].text}"`)
    return value
  }

  /** Takes the next token if it is the operator [op]. */
  take(op) {
    const found = this.tokens[0].kind === 'op' && this.tokens[0].text === op
    if (found) this.tokens.shift()
    return found
  }

  expect(op) {
    if (!this.take(op)) throw new Error(`Expected "${op}"`)
  }

  ternary() {
    const test = this.binary(0)
    if (!this.take('?')) return test
    const then = this.ternary()
    this.expect(':')
    const otherwise = this.ternary()
    return (scope) => (truthy(test(scope)) ? then(scope) : otherwise(scope))
  }

  binary(level) {
    if (level === LEVELS.length) return this.unary()
    let value = this.binary(level + 1)
    while (this.tokens[0].kind === 'op' && LEVELS[level].includes(this.tokens[0].text)) {
      const op = this.tokens.shift().text
      const left = value
      const right = this.binary(level + 1)
      value = (scope) => OPERATORS[op](left(scope), () => right(scope))
    }
    return value
  }

  unary() {
    if (this.take('!')) {
      const value = this.unary()
      return (scope) => !truthy(value(scope))
    }
    if (this.take('-')) {
      const value = this.unary()
      return (scope) => arithmetic((x) => -x)(value(scope), () => 0)
    }
    return this.postfix(this.primary())
  }

  postfix(value) {
    for (;;) {
      const target = value
      if (this.take('.')) {
        const { kind, text } = this.tokens.shift()
        if (kind !== 'name') throw new Error('Expected a name')
        value = (scope) => member(target(scope), text)
      } else if (this.take('[')) {
        const key = this.ternary()
        this.expect(']')
        value = (scope) => member(target(scope), key(scope))
      } else {
        return value
      }
    }
  }

  /** A call's argument: a value, or `name => value` for the list functions. */
  argument() {
    const [{ kind, text }, arrow] = this.tokens
    if (kind !== 'name' || arrow.text !== '=>') return this.ternary()
    this.tokens.splice(0, 2)
    const body = this.ternary()
    return (scope) => (item) => body({ ...scope, [text]: item })
  }

  /** Values with commas between them, up to [end]. */
  list(end, read = () => this.ternary()) {
    const values = []
    if (this.take(end)) return values
    do values.push(read())
    while (this.take(','))
    this.expect(end)
    return values
  }

  primary() {
    if (this.take('(')) {
      const value = this.ternary()
      this.expect(')')
      return value
    }
    if (this.take('[')) {
      const items = this.list(']')
      return (scope) => items.map((item) => item(scope))
    }
    const { kind, text, value } = this.tokens.shift()
    if (kind === 'literal') return () => value
    if (kind === 'end') throw new Error('Ends too soon')
    if (kind !== 'name') throw new Error(`Unexpected "${text}"`)
    if (Object.hasOwn(CONSTANTS, text)) return () => CONSTANTS[text]
    if (this.take('(')) {
      const args = this.list(')', () => this.argument())
      if (!Object.hasOwn(FUNCTIONS, text)) throw new Error(`unknown function "${text}"`)
      return (scope) => FUNCTIONS[text](...args.map((arg) => arg(scope)))
    }
    return (scope) => {
      if (!Object.hasOwn(scope, text)) throw new Error(`unknown name "${text}"`)
      return scope[text]
    }
  }
}

const CONSTANTS = { true: true, false: false, null: null }

/** [f] of two numbers, or null where one of the sides is none. */
const arithmetic = (f) => (left, right) => {
  const x = toNumber(left)
  const y = toNumber(right())
  return x === null || y === null ? null : f(x, y)
}

/** [f] of two numbers or two texts, which compare by their place in the alphabet. */
const comparison = (f) => (left, right) => {
  const b = right()
  const x = toNumber(left)
  const y = toNumber(b)
  if (x !== null && y !== null) return f(x, y)
  return typeof left === 'string' && typeof b === 'string' ? f(left, b) : null
}

/** The operators by the value of their left side and a function that gives their right side. */
const OPERATORS = {
  '??': (left, right) => left ?? right(),
  '||': (left, right) => (truthy(left) ? left : right()),
  '&&': (left, right) => (truthy(left) ? right() : left),
  '==': (left, right) => equal(left, right()),
  '!=': (left, right) => !equal(left, right()),
  '<': comparison((x, y) => x < y),
  '<=': comparison((x, y) => x <= y),
  '>': comparison((x, y) => x > y),
  '>=': comparison((x, y) => x >= y),
  '+': (left, right) => {
    const b = right()
    if (typeof left === 'string' || typeof b === 'string') return toText(left) + toText(b)
    return arithmetic((x, y) => x + y)(left, () => b)
  },
  '-': arithmetic((x, y) => x - y),
  '*': arithmetic((x, y) => x * y),
  '/': arithmetic((x, y) => (y === 0 ? null : x / y)),
  // Dart's remainder is never below 0.
  '%': arithmetic((x, y) => (y === 0 ? null : ((x % y) + Math.abs(y)) % Math.abs(y))),
}

/** The least or greatest of [args], leaving out what is no number. */
function extreme(pick, args) {
  const numbers = args.map(toNumber).filter((x) => x !== null)
  return numbers.length ? pick(...numbers) : null
}

function equal(a, b) {
  if (typeof a === 'number' || typeof b === 'number') {
    const x = toNumber(a)
    const y = toNumber(b)
    if (x !== null && y !== null) return x === y
  }
  return a === b || (a !== null && b !== null && toText(a) === toText(b))
}

/** [target]'s value under [key], or null where it has none. */
function member(target, key) {
  if (Array.isArray(target) || typeof target === 'string') {
    if (key === 'length') return target.length
    const i = toNumber(key)
    return Array.isArray(target) && i !== null && i >= 0 && i < target.length ? target[Math.trunc(i)] : null
  }
  return target !== null && typeof target === 'object' && Object.hasOwn(target, key) ? target[key] : null
}

/** [f] of its arguments as numbers, or null where one of them is none. */
const math = (f) => (...args) => {
  const numbers = args.map(toNumber)
  return numbers.includes(null) ? null : f(...numbers)
}

/** [f] of a list and what its function gives for an item, or the item itself without one. What is no list is empty. */
const over = (f) => (list, of = (item) => item) => f(Array.isArray(list) ? list : [], of)

/** The functions the card uses. Kiosk Satellite has more: add one here, as `template_expr.dart` has it, to use it. */
const FUNCTIONS = {
  round: math((x, digits = 0) => {
    const factor = 10 ** digits
    // Dart rounds a half away from 0.
    return (Math.sign(x) * Math.round(Math.abs(x) * factor)) / factor
  }),
  min: (...args) => extreme(Math.min, args),
  max: (...args) => extreme(Math.max, args),
  clamp: math((x, low, high) => (low > high ? null : Math.min(Math.max(x, low), high))),
  floor: math(Math.floor),
  sqrt: math((x) => (x < 0 ? null : Math.sqrt(x))),
  // Of an angle in degrees.
  sin: math((x) => Math.sin((x * Math.PI) / 180)),
  len: (v) => (Array.isArray(v) ? v.length : toText(v).length),
  contains: (v, x) => (Array.isArray(v) ? v.some((item) => equal(item, x)) : toText(v).includes(toText(x))),
  slice: (v, start, end) => (Array.isArray(v) ? v : toText(v)).slice(toNumber(start) ?? 0, toNumber(end) ?? undefined),
  lower: (v) => toText(v).toLowerCase(),
  upper: (v) => toText(v).toUpperCase(),
  map: over((list, of) => list.map((item) => of(item))),
  filter: over((list, of) => list.filter((item) => truthy(of(item)))),
  count: over((list, of) => list.filter((item) => truthy(of(item))).length),
  sum: over((list, of) => list.reduce((total, item) => total + (toNumber(of(item)) ?? 0), 0)),
  alpha: (color, opacity) => {
    const { r, g, b } = toColor(color)
    return new Color(r, g, b, Math.min(Math.max(toNumber(opacity) ?? 1, 0), 1))
  },
  mix: (from, to, share) => {
    const [a, b] = [toColor(from), toColor(to)]
    const t = Math.min(Math.max(toNumber(share) ?? 0.5, 0), 1)
    const at = (key) => a[key] + (b[key] - a[key]) * t
    return new Color(Math.round(at('r')), Math.round(at('g')), Math.round(at('b')), at('a'))
  },
}

// ── Values ─────────────────────────────────────────────────────────

function toNumber(v) {
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string' && /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i.test(v)) return Number(v)
  return null
}

function truthy(v) {
  if (v === null || v === undefined || v === false || v === 0) return false
  if (typeof v === 'string') return v !== '' && v !== 'off' && v !== 'false'
  if (Array.isArray(v)) return v.length > 0
  return true
}

const toText = (v) => (v === null || v === undefined ? '' : String(v))

// ── Colors ─────────────────────────────────────────────────────────

class Color {
  constructor(r, g, b, a) {
    Object.assign(this, { r, g, b, a })
  }

  toString() {
    return `rgba(${this.r}, ${this.g}, ${this.b}, ${this.a})`
  }
}

/** The names the card editor's color picker stores, as in Kiosk Satellite's `namedCardColors`. */
const NAMED_COLORS = {
  red: '#f44336', pink: '#e91e63', purple: '#926bc7', 'deep-purple': '#6e41ab', indigo: '#3f51b5', blue: '#2196f3',
  'light-blue': '#03a9f4', cyan: '#00bcd4', teal: '#009688', green: '#4caf50', 'light-green': '#8bc34a',
  lime: '#cddc39', yellow: '#ffeb3b', amber: '#ffc107', orange: '#ff9800', 'deep-orange': '#ff6f22',
  brown: '#795548', 'light-grey': '#bdbdbd', grey: '#9e9e9e', 'dark-grey': '#606060', 'blue-grey': '#607d8b',
  black: '#000000', white: '#ffffff',
}

function toColor(v) {
  if (v instanceof Color) return v
  const text = toText(v).trim().toLowerCase()
  const name = Object.hasOwn(NAMED_COLORS, text) ? NAMED_COLORS[text] : text
  let hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(name)?.[1]
  if (hex) {
    if (hex.length === 3) hex = hex.replace(/./g, '$&$&')
    const part = (i) => parseInt(hex.slice(i, i + 2), 16)
    return new Color(part(0), part(2), part(4), hex.length === 8 ? part(6) / 255 : 1)
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(name)
  if (!rgb) throw new Error(`"${v}" is no color`)
  return new Color(...rgb.slice(1, 4).map((x) => Math.min(Math.round(x), 255)), rgb[4] ? Math.min(rgb[4], 1) : 1)
}
