"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { exportAdminKpiCsvAction } from "@/features/admin/actions";
import type { AdminKpiAnalytics } from "@/lib/admin/analytics-core";

export interface AdminKpiAnalyticsSectionProps {
  analytics: AdminKpiAnalytics;
  availableCities: string[];
  usingPreMigrationFallback?: boolean;
}

export function AdminKpiAnalyticsSection({
  analytics,
  availableCities,
  usingPreMigrationFallback,
}: AdminKpiAnalyticsSectionProps) {
  const router = useRouter();
  const [startDate, setStartDate] = useState(analytics.window.startDate);
  const [endDate, setEndDate] = useState(analytics.window.endDate);
  const [city, setCity] = useState(analytics.window.cityFilter ?? "");
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const applyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    if (city.trim()) params.set("city", city.trim());
    router.push(`/admin/reports?${params.toString()}`);
  };

  const resetFilters = () => {
    setCity("");
    router.push("/admin/reports");
  };

  const handleExportCsv = () => {
    setExportMessage(null);
    startTransition(async () => {
      const res = await exportAdminKpiCsvAction({
        startDate,
        endDate,
        city: city || undefined,
      });
      if (res.status === "error" || !res.csv) {
        setExportMessage(res.message ?? "Unable to export aggregate KPI CSV.");
        return;
      }

      const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = res.filename ?? "little-steps-admin-kpis.csv";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setExportMessage("Aggregate KPI report CSV downloaded (zero PII included).");
    });
  };

  return (
    <section className="space-y-5">
      <div className="rounded-[1.75rem] border border-foreground/10 bg-[#FFFDF9] p-5 sm:p-6 shadow-[0_14px_34px_-26px_rgba(29,35,50,0.22)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-wider text-foreground-muted uppercase">
              Marketplace Executive KPIs
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-foreground">
              Platform Operations &amp; Conversion Summary
            </h2>
            <p className="mt-0.5 text-xs text-foreground-muted">
              Aggregated metrics over {analytics.window.startDate} to {analytics.window.endDate}
              {analytics.window.cityFilter ? ` · Filtered to ${analytics.window.cityFilter}` : ""}.
            </p>
          </div>

          <button
            type="button"
            disabled={isPending}
            onClick={handleExportCsv}
            className="rounded-full border border-foreground/15 bg-foreground px-4 py-2 text-xs font-semibold text-background hover:bg-foreground/90 disabled:opacity-60"
          >
            {isPending ? "Generating CSV…" : "Export Aggregate CSV"}
          </button>
        </div>

        <form
          onSubmit={applyFilters}
          className="mt-4 grid gap-3 border-t border-foreground/8 pt-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div>
            <label htmlFor="kpi-start" className="block text-[11px] font-semibold text-foreground-muted">
              Start date
            </label>
            <input
              id="kpi-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
          <div>
            <label htmlFor="kpi-end" className="block text-[11px] font-semibold text-foreground-muted">
              End date
            </label>
            <input
              id="kpi-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
            />
          </div>
          <div>
            <label htmlFor="kpi-city" className="block text-[11px] font-semibold text-foreground-muted">
              City
            </label>
            <select
              id="kpi-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-xs text-foreground"
            >
              <option value="">All cities</option>
              {availableCities.map((c) => (
                <option key={c} value={c.toLowerCase()}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="rounded-full bg-mint-accent px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
            >
              Apply Window
            </button>
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-full border border-foreground/15 bg-background px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-surface"
            >
              Reset
            </button>
          </div>
        </form>

        {exportMessage ? (
          <p className="mt-3 rounded-xl border border-[#9CD5BE] bg-mint-soft/75 px-3.5 py-2 text-xs font-medium text-[#1E543E]">
            {exportMessage}
          </p>
        ) : null}
        {usingPreMigrationFallback ? (
          <p className="mt-3 rounded-xl border border-[#AFCDE9] bg-sky-soft/60 px-3.5 py-2 text-xs text-[#224A70]">
            Running live TypeScript aggregation fallback until proposed migration{" "}
            <code className="font-mono text-[10px]">20261224040000_step2_marketplace_modules.sql</code> is applied.
          </p>
        ) : null}
      </div>

      {/* Primary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5">
          <p className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
            Registered Accounts
          </p>
          <p className="mt-1.5 text-2xl font-bold text-foreground">
            {analytics.users.totalRegistered}
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            {analytics.users.totalParents} Parents ({analytics.users.approvedParents} approved,{" "}
            {analytics.users.pendingParents} pending) · {analytics.users.totalProviders} Providers
          </p>
        </div>

        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5">
          <p className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
            Booking Conversion Rate
          </p>
          <p className="mt-1.5 text-2xl font-bold text-foreground">
            {analytics.bookings.conversionRatePercent.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            {analytics.bookings.accepted + analytics.bookings.completed} accepted/completed of{" "}
            {analytics.bookings.totalInPeriod} requests in window
          </p>
        </div>

        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5">
          <p className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
            Slot Utilization
          </p>
          <p className="mt-1.5 text-2xl font-bold text-foreground">
            {analytics.utilization.averageUtilizationPercent.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            {analytics.utilization.totalBooked} booked / {analytics.utilization.totalCapacity} active capacity
          </p>
        </div>

        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5">
          <p className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
            Subscription Adoption
          </p>
          <p className="mt-1.5 text-2xl font-bold text-foreground">
            {analytics.subscriptions.adoptionRatePercent.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            {analytics.subscriptions.activeSubscriptions} active plans across approved families
          </p>
        </div>
      </div>

      {/* Operational Health + Demo Payment Isolation */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 space-y-2">
          <p className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
            Trust, Safety &amp; Disputes
          </p>
          <dl className="grid grid-cols-2 gap-3 text-xs pt-1">
            <div>
              <dt className="text-foreground-muted">Open Disputes</dt>
              <dd className="text-lg font-bold text-foreground">
                {analytics.operations.pendingDisputes}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Resolved Disputes</dt>
              <dd className="text-lg font-bold text-[#1E543E]">
                {analytics.operations.resolvedDisputes}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Expiring Certs (30d)</dt>
              <dd className="text-lg font-bold text-[#9A5B13]">
                {analytics.operations.expiringCertifications30d}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Caregivers Pending BG</dt>
              <dd className="text-lg font-bold text-foreground">
                {analytics.operations.pendingCaregiverVerifications}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5 space-y-2">
          <p className="font-mono text-[10px] font-semibold text-foreground-muted uppercase">
            Satisfaction &amp; Centres
          </p>
          <dl className="grid grid-cols-2 gap-3 text-xs pt-1">
            <div>
              <dt className="text-foreground-muted">Published Reviews</dt>
              <dd className="text-lg font-bold text-foreground">
                {analytics.satisfaction.publishedReviews}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Average Rating</dt>
              <dd className="text-lg font-bold text-foreground">
                {analytics.satisfaction.averageRating > 0
                  ? `${analytics.satisfaction.averageRating.toFixed(2)} ★`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Published Centres</dt>
              <dd className="text-lg font-bold text-[#1E543E]">
                {analytics.centers.published}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Verified Providers</dt>
              <dd className="text-lg font-bold text-foreground">
                {analytics.providers.verified}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-[1.5rem] border border-[#E7CD7E] bg-[#FFFDF6] p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[10px] font-semibold text-[#7A5708] uppercase">
              Demo Payment Activity
            </p>
            <span className="rounded-full border border-[#E7CD7E] bg-[#FFF7DF] px-2 py-0.5 font-mono text-[9px] font-bold text-[#7A5708]">
              DEMO MODE ONLY
            </span>
          </div>
          <p className="text-[11px] text-foreground-muted">
            Simulated evaluation attempts only — no real revenue or money processing occurs.
          </p>
          <dl className="grid grid-cols-2 gap-3 text-xs pt-1">
            <div>
              <dt className="text-foreground-muted">Total Attempts</dt>
              <dd className="text-lg font-bold text-foreground">
                {analytics.demoPayments.totalTransactions}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Simulated Success</dt>
              <dd className="text-lg font-bold text-[#1E543E]">
                {analytics.demoPayments.successfulCount}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Simulated Failed</dt>
              <dd className="text-lg font-bold text-[#9E3121]">
                {analytics.demoPayments.failedCount}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Simulated Cancelled</dt>
              <dd className="text-lg font-bold text-foreground-muted">
                {analytics.demoPayments.cancelledCount}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* City Distribution */}
      {analytics.centers.cityDistribution.length > 0 ? (
        <div className="rounded-[1.5rem] border border-foreground/8 bg-[#FFFDF9] p-5">
          <h3 className="text-sm font-bold text-foreground">City Coverage Distribution</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {analytics.centers.cityDistribution.map((row) => (
              <div
                key={row.city}
                className="flex items-center justify-between rounded-xl border border-foreground/8 bg-surface/55 px-3.5 py-2.5 text-xs"
              >
                <span className="font-semibold text-foreground">{row.city}</span>
                <span className="font-mono text-[11px] text-foreground-muted">
                  {row.published}/{row.total} live
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
