// AskUserQuestion and priority_read of the Pi host take one question shape, from one object.
// The test sits here because hosts/pi/package_layout.test.ts pins the test titles and expect calls of that package.
import { expect, test } from 'vitest'
import { questionTool } from '../hosts/pi/question_hold/question_tool'
import { createPriorityReadTool } from '../hosts/pi/stop_reading/priority_read_tool'

type Schema = { properties: Record<string, { items: unknown }> }

test('priority_read open_question takes the same item schema object as AskUserQuestion questions', () => {
  const asked = questionTool({} as never).parameters as unknown as Schema
  const read = createPriorityReadTool({} as never).parameters as Schema
  expect(read.properties.open_question?.items).toBe(asked.properties.questions?.items)
})
