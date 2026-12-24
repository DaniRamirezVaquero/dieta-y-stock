import type { ReaderViewProps } from '../readerTabs'

export function ReaderWide({ report }: ReaderViewProps) {
  return <p>{report.person.name}</p>
}
