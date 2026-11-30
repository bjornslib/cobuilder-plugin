// The text layout of the reader pane: styled lines, wrapping, the frame rows, and boxes. It knows no card, no reading, and no host.
// A line is a list of segments, each with one style. A segment never holds a line break.
export type Style = '' | 'bold' | 'dim' | 'red' | 'yellow' | 'green' | 'cyan'
export type Seg = [text: string, style?: Style]
export type Line = Seg[]

const SGR = { bold: 1, dim: 2, red: 31, green: 32, yellow: 33, cyan: 36 }
const paint = ([text, style]: Seg) => (style ? `\x1b[${SGR[style]}m${text}\x1b[0m` : text)
const len = (text: string) => [...text].length
const used = (line: Line) => line.reduce((n, [text]) => n + len(text), 0)

// The line cut at `w` columns, with an ellipsis where it is cut.
function clip(line: Line, w: number): Line {
  const out: Line = []
  let left = w
  for (const [text, style] of line) {
    if (left <= 0) break
    out.push([len(text) <= left ? text : `${[...text].slice(0, left - 1).join('')}…`, style])
    left -= len(text)
  }
  return out
}

function wrap(text: string, w: number): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = []
    let line = ''
    for (const word of paragraph.split(' ')) {
      if (!word && !line) continue
      if (line && len(line) + 1 + len(word) <= w) {
        line += ` ${word}`
        continue
      }
      if (line) lines.push(line.trimEnd())
      let rest = word
      while (len(rest) > w) {
        lines.push([...rest].slice(0, w).join(''))
        rest = [...rest].slice(w).join('')
      }
      line = rest
    }
    return [...lines, line.trimEnd()]
  })
}

// The text wrapped to `w` columns, each row indented by `indent`.
export const para = (text: string, w: number, style: Style = '', indent = 0): Line[] => wrap(text, w - indent).map((t) => [[' '.repeat(indent) + t, style]])

const edge = (text: string, focused: boolean): Seg => [text, focused ? 'cyan' : 'dim']

// One framed row: the line cut or padded to the inner width.
export function row(line: Line, width: number, focused: boolean): string {
  const shown = clip(line, width - 4)
  return [edge('│', focused), [' '] as Seg, ...shown, [' '.repeat(width - 4 - used(shown) + 1)] as Seg, edge('│', focused)].map(paint).join('')
}

// The top and the bottom border. A line in the border sits between spaces.
export function rule(left: string, right: string, line: Line, width: number, focused: boolean): string {
  const shown = clip(line, width - 4)
  const text: Line = shown.length ? [[' '], ...shown, [' ']] : []
  return [edge(left, focused), ...text, edge('─'.repeat(width - 2 - used(text)) + right, focused)].map(paint).join('')
}

// A box of width `w` around lines that are at most w - 4 wide.
export function box(title: string, body: Line[], w: number, style: Style): Line[] {
  const head = title ? ` ${title} ` : ''
  const side = (line: Line): Line => [['│ ', style], ...clip(line, w - 4), [' '.repeat(w - 4 - used(clip(line, w - 4))) + ' │', style]]
  return [[[`╭${head}${'─'.repeat(w - 2 - len(head))}╮`, style]], ...body.map(side), [[`╰${'─'.repeat(w - 2)}╯`, style]]]
}
