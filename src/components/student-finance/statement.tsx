import { WafeqAccountDocuments, type AccountingStudent } from './wafeq-account-documents';
/** All statement entries read Wafeq directly. Only student identities cross this boundary. */
export function StatementButton({ students }: { students: AccountingStudent[]; title?: string }) {
  return <WafeqAccountDocuments students={students} />;
}
