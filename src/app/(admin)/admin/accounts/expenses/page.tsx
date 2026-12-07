import { Suspense } from 'react';
import { ExpensesScreen } from '@/components/accounts/expenses/ExpensesScreen';

export const metadata = { title: 'Expenses' };

export default function Page() {
  return (
    <Suspense>
      <ExpensesScreen />
    </Suspense>
  );
}
