import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';

const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Transactions = lazy(() => import('@/pages/Transactions'));
const Budget = lazy(() => import('@/pages/Budget'));
const MonthlyOverview = lazy(() => import('@/pages/MonthlyOverview'));
const Investments = lazy(() => import('@/pages/Investments'));
const Committee = lazy(() => import('@/pages/Committee'));
const Mortgage = lazy(() => import('@/pages/Mortgage'));
const Pillar3a = lazy(() => import('@/pages/Pillar3a'));
const Portfolio = lazy(() => import('@/pages/Portfolio'));
const Analytics = lazy(() => import('@/pages/Analytics'));
const Subscriptions = lazy(() => import('@/pages/Subscriptions'));
const Crypto = lazy(() => import('@/pages/Crypto'));
const Import = lazy(() => import('@/pages/Import'));
const WorkExpenses = lazy(() => import('@/pages/WorkExpenses'));
const Reports = lazy(() => import('@/pages/Reports'));
const Review = lazy(() => import('@/pages/Review'));
const Reconciliation = lazy(() => import('@/pages/Reconciliation'));
const ReportArchive = lazy(() => import('@/pages/ReportArchive'));
const DataQuality = lazy(() => import('@/pages/DataQuality'));
const Settings = lazy(() => import('@/pages/Settings'));

function PageFallback() {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-sage-600" />
    </div>
  );
}

export function AppRouter() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/budget" element={<Budget />} />
        <Route path="/monthly" element={<MonthlyOverview />} />
        <Route path="/analytics" element={<Analytics />} />
        <Route path="/subscriptions" element={<Subscriptions />} />
        <Route path="/portfolio" element={<Portfolio />} />
        <Route path="/investments" element={<Investments />} />
        <Route path="/committee" element={<Committee />} />
        <Route path="/mortgage" element={<Mortgage />} />
        <Route path="/pillar3a" element={<Pillar3a />} />
        <Route path="/crypto" element={<Crypto />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/review" element={<Review />} />
        <Route path="/reconciliation" element={<Reconciliation />} />
        <Route path="/report-archive" element={<ReportArchive />} />
        <Route path="/data-quality" element={<DataQuality />} />
        <Route path="/work-expenses" element={<WorkExpenses />} />
        <Route path="/import" element={<Import />} />
        <Route path="/settings" element={<Settings />} />
      </Routes>
    </Suspense>
  );
}
