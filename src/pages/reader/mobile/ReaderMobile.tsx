import type { ReaderViewProps } from '../readerTabs'

export function ReaderMobile({ report }: ReaderViewProps) {
  return <p>{report.person.name}</p>
}
