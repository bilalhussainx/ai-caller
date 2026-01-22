'use client';

import { useEffect, useState } from 'react';
import { api, PhoneNumber, AvailableNumber } from '@/lib/api';
import { Card, CardHeader, CardTitle, CardContent, Button, Input } from '@/components/ui';

export default function PhonePage() {
  const [phoneNumbers, setPhoneNumbers] = useState<PhoneNumber[]>([]);
  const [availableNumbers, setAvailableNumbers] = useState<AvailableNumber[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [isProvisioning, setIsProvisioning] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [searchAreaCode, setSearchAreaCode] = useState('');

  useEffect(() => {
    loadPhoneNumbers();
  }, []);

  const loadPhoneNumbers = async () => {
    try {
      const data = await api.getPhoneNumbers();
      setPhoneNumbers(data.numbers);
    } catch (err: any) {
      setError(err.message || 'Failed to load phone numbers');
    } finally {
      setIsLoading(false);
    }
  };

  const searchNumbers = async () => {
    if (!searchAreaCode || searchAreaCode.length < 3) {
      setError('Please enter a valid area code (3 digits)');
      return;
    }

    setError('');
    setIsSearching(true);
    setAvailableNumbers([]);

    try {
      const data = await api.searchPhoneNumbers(searchAreaCode);
      setAvailableNumbers(data.numbers);
      if (data.numbers.length === 0) {
        setError('No numbers available in this area code. Try a different one.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to search for numbers');
    } finally {
      setIsSearching(false);
    }
  };

  const provisionNumber = async (phoneNumber: string) => {
    setError('');
    setIsProvisioning(phoneNumber);

    try {
      await api.provisionPhoneNumber(phoneNumber);
      await loadPhoneNumbers();
      setAvailableNumbers([]);
      setSearchAreaCode('');
    } catch (err: any) {
      setError(err.message || 'Failed to provision number');
    } finally {
      setIsProvisioning(null);
    }
  };

  const releaseNumber = async (id: string) => {
    if (!confirm('Are you sure you want to release this phone number? This action cannot be undone.')) {
      return;
    }

    setError('');

    try {
      await api.releasePhoneNumber(id);
      await loadPhoneNumbers();
    } catch (err: any) {
      setError(err.message || 'Failed to release number');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const activeNumber = phoneNumbers.find((p) => p.status === 'active');

  return (
    <div className="space-y-8 max-w-3xl">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          Phone Number
        </h1>
        <p className="text-gray-600 dark:text-gray-400 mt-1">
          Manage your AI assistant&apos;s phone number.
        </p>
      </div>

      {error && (
        <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        </div>
      )}

      {/* Current Phone Number */}
      {activeNumber ? (
        <Card>
          <CardHeader>
            <CardTitle>Your Phone Number</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-green-100 dark:bg-green-900/30 rounded-lg flex items-center justify-center">
                  <svg className="w-6 h-6 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                </div>
                <div>
                  <p className="text-2xl font-bold text-gray-900 dark:text-white">
                    {activeNumber.phoneNumber}
                  </p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">
                      Active
                    </span>
                    <span className="text-sm text-gray-500 dark:text-gray-400">
                      Since {new Date(activeNumber.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
              <Button variant="danger" onClick={() => releaseNumber(activeNumber.id)}>
                Release Number
              </Button>
            </div>

            <div className="mt-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
              <h4 className="font-medium text-blue-900 dark:text-blue-100">
                How to Use
              </h4>
              <p className="text-sm text-blue-700 dark:text-blue-300 mt-1">
                Callers can reach your AI assistant by dialing this number. The assistant will
                handle appointment scheduling based on your business settings and calendar availability.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Search for Number */}
          <Card>
            <CardHeader>
              <CardTitle>Get a Phone Number</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <p className="text-gray-600 dark:text-gray-400 mb-4">
                Search for an available phone number by area code. Your AI assistant will answer
                calls to this number.
              </p>

              <div className="flex gap-4">
                <Input
                  id="areaCode"
                  placeholder="Enter area code (e.g., 415)"
                  value={searchAreaCode}
                  onChange={(e) => setSearchAreaCode(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  className="flex-1"
                />
                <Button onClick={searchNumbers} isLoading={isSearching}>
                  Search
                </Button>
              </div>

              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                Enter a 3-digit US area code to search for available numbers.
              </p>
            </CardContent>
          </Card>

          {/* Available Numbers */}
          {availableNumbers.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Available Numbers</CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="space-y-3">
                  {availableNumbers.map((number) => (
                    <div
                      key={number.phoneNumber}
                      className="flex items-center justify-between p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                    >
                      <div>
                        <p className="font-semibold text-gray-900 dark:text-white">
                          {number.friendlyName}
                        </p>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          {number.locality && `${number.locality}, `}
                          {number.region}
                        </p>
                        <div className="flex gap-2 mt-1">
                          {number.capabilities.voice && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                              Voice
                            </span>
                          )}
                          {number.capabilities.sms && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                              SMS
                            </span>
                          )}
                        </div>
                      </div>
                      <Button
                        onClick={() => provisionNumber(number.phoneNumber)}
                        isLoading={isProvisioning === number.phoneNumber}
                        disabled={!!isProvisioning}
                      >
                        Select
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Pricing Info */}
      <Card>
        <CardContent>
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 bg-gray-100 dark:bg-gray-800 rounded-lg flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-gray-600 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <h4 className="font-medium text-gray-900 dark:text-white">Pricing</h4>
              <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                Phone numbers are billed monthly. You&apos;ll also be charged per minute for incoming
                calls handled by the AI assistant. Check your plan details for specific rates.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
