import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { ChatSidebar, ConversationList } from './chat'
import { ExpandableTable } from '../src/ui/ExpandableTable'
import { DataTable } from './content'

const none = () => {}
const table = { caption: 'Topics', note: '', rows: [] as { name: string; n: number }[], columns: [{ key: 'name' as const, label: 'Name' }, { key: 'n' as const, label: 'N' }] }

test('lists with nothing in them say so', () => {
  render(<><ChatSidebar chats={[]} active="" onOpen={none} onNew={none} /><ConversationList chats={[]} active="" onOpen={none} onPin={none} /></>)
  expect(screen.getAllByText('Your chats will appear here.')).toHaveLength(2)
})
test('tables with no rows say so', () => {
  render(<><DataTable {...table} /><ExpandableTable {...table} detail={() => null} /></>)
  expect(screen.getAllByText('Nothing to show yet.')).toHaveLength(2)
  expect(screen.getByText('0 rows')).toBeTruthy()
})
