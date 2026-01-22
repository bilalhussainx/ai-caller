const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface FetchOptions extends RequestInit {
  token?: string;
}

class APIClient {
  private baseUrl: string;
  private token: string | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  setToken(token: string | null) {
    this.token = token;
    if (typeof window !== 'undefined') {
      if (token) {
        localStorage.setItem('token', token);
      } else {
        localStorage.removeItem('token');
      }
    }
  }

  getToken(): string | null {
    if (this.token) return this.token;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('token');
    }
    return null;
  }

  private async fetch<T>(endpoint: string, options: FetchOptions = {}): Promise<T> {
    const token = options.token || this.getToken();

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    if (token) {
      (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Request failed' }));
      throw new Error(error.error || error.message || 'Request failed');
    }

    return response.json();
  }

  // Auth endpoints
  async register(data: { email: string; password: string; businessName: string }) {
    return this.fetch<{ token: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async login(data: { email: string; password: string }) {
    return this.fetch<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getMe() {
    return this.fetch<{ user: User; business: Business }>('/auth/me');
  }

  async getGoogleAuthUrl() {
    return this.fetch<{ url: string }>('/auth/google');
  }

  // Dashboard endpoints
  async getOverview() {
    return this.fetch<DashboardOverview>('/api/dashboard/overview');
  }

  async getBusiness() {
    return this.fetch<{ business: Business }>('/api/dashboard/business');
  }

  async updateBusiness(data: Partial<Business>) {
    return this.fetch<{ business: Business }>('/api/dashboard/business', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // Phone endpoints
  async searchPhoneNumbers(areaCode: string, country = 'US') {
    return this.fetch<{ numbers: AvailableNumber[] }>(
      `/api/dashboard/phone/search?areaCode=${areaCode}&country=${country}`
    );
  }

  async getPhoneNumbers() {
    return this.fetch<{ numbers: PhoneNumber[] }>('/api/dashboard/phone');
  }

  async provisionPhoneNumber(phoneNumber: string) {
    return this.fetch<{ number: PhoneNumber }>('/api/dashboard/phone/provision', {
      method: 'POST',
      body: JSON.stringify({ phoneNumber }),
    });
  }

  async releasePhoneNumber(id: string) {
    return this.fetch<{ success: boolean }>(`/api/dashboard/phone/${id}`, {
      method: 'DELETE',
    });
  }

  // Calendar endpoints
  async getCalendarAuthUrl() {
    return this.fetch<{ authUrl: string }>('/api/dashboard/calendar/auth-url');
  }

  async getCalendarStatus() {
    return this.fetch<{ connected: boolean; calendarId: string | null }>(
      '/api/dashboard/calendar/status'
    );
  }

  async disconnectCalendar() {
    return this.fetch<{ success: boolean }>('/api/dashboard/calendar/disconnect', {
      method: 'DELETE',
    });
  }

  // Appointments
  async getAppointments(params?: { from?: string; to?: string; status?: string }) {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    return this.fetch<{ appointments: Appointment[] }>(
      `/api/dashboard/appointments${query ? `?${query}` : ''}`
    );
  }
}

// Types
export interface User {
  id: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
}

export interface Business {
  id: string;
  name: string;
  timezone: string;
  hoursStart: string;
  hoursEnd: string;
  appointmentDurationMinutes: number;
  workingDays: number[];
}

export interface PhoneNumber {
  id: string;
  phoneNumber: string;
  status: 'active' | 'suspended' | 'released';
  createdAt: string;
}

export interface AvailableNumber {
  phoneNumber: string;
  friendlyName: string;
  locality?: string;
  region?: string;
  capabilities: {
    voice: boolean;
    sms: boolean;
  };
}

export interface Appointment {
  id: string;
  callerName: string;
  callerPhone: string;
  purpose: string;
  startTime: string;
  endTime: string;
  status: 'confirmed' | 'cancelled' | 'completed' | 'no_show';
  createdAt: string;
}

export interface DashboardOverview {
  business: {
    name: string;
    timezone: string;
    hours: string;
  };
  phone: {
    number: string;
    status: string;
  } | null;
  calendar: {
    connected: boolean;
  };
  stats: {
    appointmentsLast30Days: number;
    upcomingAppointments: number;
  };
}

export const api = new APIClient(API_BASE_URL);
