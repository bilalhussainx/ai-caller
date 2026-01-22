'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, DashboardOverview } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardContent, Button } from '@/components/ui';

export default function DashboardPage() {
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadOverview();
  }, []);

  const loadOverview = async () => {
    try {
      const data = await api.getOverview();
      setOverview(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard');
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-12">
        <p className="text-red-500 mb-4">{error}</p>
        <Button onClick={loadOverview}>Retry</Button>
      </div>
    );
  }

  const setupSteps = [
    {
      title: 'Business Settings',
      description: 'Configure your business name, hours, and timezone',
      completed: !!overview?.business?.name,
      href: '/dashboard/settings',
    },
    {
      title: 'Phone Number',
      description: 'Get a dedicated phone number for your AI assistant',
      completed: !!overview?.phone,
      href: '/dashboard/phone',
    },
    {
      title: 'Calendar',
      description: 'Connect Google Calendar to enable appointment booking',
      completed: overview?.calendar?.connected || false,
      href: '/dashboard/calendar',
    },
  ];

  const allSetupComplete = setupSteps.every((step) => step.completed);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          Welcome back, {overview?.business?.name || 'there'}!
        </h1>
        <p className="text-gray-600 dark:text-gray-400 mt-1">
          Here&apos;s an overview of your AI phone assistant.
        </p>
      </div>

      {/* Setup Progress */}
      {!allSetupComplete && (
        <Card>
          <CardHeader>
            <CardTitle>Complete Your Setup</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="space-y-4">
              {setupSteps.map((step, index) => (
                <Link
                  key={step.title}
                  href={step.href}
                  className="flex items-center gap-4 p-4 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                      step.completed
                        ? 'bg-green-100 dark:bg-green-900/30'
                        : 'bg-gray-100 dark:bg-gray-800'
                    }`}
                  >
                    {step.completed ? (
                      <svg className="w-5 h-5 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
                        {index + 1}
                      </span>
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-gray-900 dark:text-white">
                      {step.title}
                    </p>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      {step.description}
                    </p>
                  </div>
                  <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Phone Number Status */}
        <Card>
          <CardContent>
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${
                overview?.phone ? 'bg-green-100 dark:bg-green-900/30' : 'bg-gray-100 dark:bg-gray-800'
              }`}>
                <svg className={`w-6 h-6 ${
                  overview?.phone ? 'text-green-600 dark:text-green-400' : 'text-gray-400'
                }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Phone Number</p>
                <p className="text-lg font-semibold text-gray-900 dark:text-white">
                  {overview?.phone?.number || 'Not configured'}
                </p>
                {overview?.phone && (
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                    overview.phone.status === 'active'
                      ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400'
                      : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400'
                  }`}>
                    {overview.phone.status}
                  </span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Calendar Status */}
        <Card>
          <CardContent>
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${
                overview?.calendar?.connected ? 'bg-green-100 dark:bg-green-900/30' : 'bg-gray-100 dark:bg-gray-800'
              }`}>
                <svg className={`w-6 h-6 ${
                  overview?.calendar?.connected ? 'text-green-600 dark:text-green-400' : 'text-gray-400'
                }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Google Calendar</p>
                <p className="text-lg font-semibold text-gray-900 dark:text-white">
                  {overview?.calendar?.connected ? 'Connected' : 'Not connected'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Appointments */}
        <Card>
          <CardContent>
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                <svg className="w-6 h-6 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Appointments (30d)</p>
                <p className="text-lg font-semibold text-gray-900 dark:text-white">
                  {overview?.stats?.appointmentsLast30Days || 0}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {overview?.stats?.upcomingAppointments || 0} upcoming
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Business Hours */}
      {overview?.business && (
        <Card>
          <CardHeader>
            <CardTitle>Business Information</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Business Name</p>
                <p className="font-medium text-gray-900 dark:text-white">{overview.business.name}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Business Hours</p>
                <p className="font-medium text-gray-900 dark:text-white">{overview.business.hours}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Timezone</p>
                <p className="font-medium text-gray-900 dark:text-white">{overview.business.timezone}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Quick Actions */}
      {allSetupComplete && (
        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-4">
              <Link href="/dashboard/appointments">
                <Button variant="secondary">View Appointments</Button>
              </Link>
              <Link href="/dashboard/settings">
                <Button variant="secondary">Update Settings</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
