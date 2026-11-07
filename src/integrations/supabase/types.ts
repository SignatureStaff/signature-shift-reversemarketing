export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          key: string
          value: string
        }
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      app_users: {
        Row: {
          email: string | null
          name: string
          roles: string[]
          user_id: string
        }
        Insert: {
          email?: string | null
          name: string
          roles?: string[]
          user_id: string
        }
        Update: {
          email?: string | null
          name?: string
          roles?: string[]
          user_id?: string
        }
        Relationships: []
      }
      audit_flags: {
        Row: {
          active: boolean
          flagged_at: string
          flagged_by: string | null
          id: string
          issue: string
          note: string | null
          worker_id: string
        }
        Insert: {
          active?: boolean
          flagged_at?: string
          flagged_by?: string | null
          id?: string
          issue: string
          note?: string | null
          worker_id: string
        }
        Update: {
          active?: boolean
          flagged_at?: string
          flagged_by?: string | null
          id?: string
          issue?: string
          note?: string | null
          worker_id?: string
        }
        Relationships: []
      }
      bookings: {
        Row: {
          classification_id: string
          client_id: string
          client_name: string
          end_at: string
          job_id: string
          region: string | null
          role: string | null
          site_id: string | null
          site_name: string | null
          start_at: string
          worker_id: string
        }
        Insert: {
          classification_id: string
          client_id: string
          client_name: string
          end_at: string
          job_id: string
          region?: string | null
          role?: string | null
          site_id?: string | null
          site_name?: string | null
          start_at: string
          worker_id: string
        }
        Update: {
          classification_id?: string
          client_id?: string
          client_name?: string
          end_at?: string
          job_id?: string
          region?: string | null
          role?: string | null
          site_id?: string | null
          site_name?: string | null
          start_at?: string
          worker_id?: string
        }
        Relationships: []
      }
      clearances: {
        Row: {
          ccc_cleared: boolean
          note: string | null
          rsa_or_rmlv_expiry: string | null
          updated_at: string
          updated_by: string | null
          worker_id: string
        }
        Insert: {
          ccc_cleared?: boolean
          note?: string | null
          rsa_or_rmlv_expiry?: string | null
          updated_at?: string
          updated_by?: string | null
          worker_id: string
        }
        Update: {
          ccc_cleared?: boolean
          note?: string | null
          rsa_or_rmlv_expiry?: string | null
          updated_at?: string
          updated_by?: string | null
          worker_id?: string
        }
        Relationships: []
      }
      favourites: {
        Row: {
          client_id: string
          worker_id: string
        }
        Insert: {
          client_id: string
          worker_id: string
        }
        Update: {
          client_id?: string
          worker_id?: string
        }
        Relationships: []
      }
      jobadder_auth: {
        Row: {
          id: number
          refresh_token: string | null
          updated_at: string
        }
        Insert: {
          id?: number
          refresh_token?: string | null
          updated_at?: string
        }
        Update: {
          id?: number
          refresh_token?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      offers: {
        Row: {
          id: string
          job_id: string
          offered_at: string
          offered_by: string | null
          status: string
          worker_id: string
        }
        Insert: {
          id?: string
          job_id: string
          offered_at?: string
          offered_by?: string | null
          status?: string
          worker_id: string
        }
        Update: {
          id?: string
          job_id?: string
          offered_at?: string
          offered_by?: string | null
          status?: string
          worker_id?: string
        }
        Relationships: []
      }
      shifts: {
        Row: {
          classification_id: string
          client_id: string
          client_name: string
          end_at: string
          job_id: string
          needed: number
          refreshed_at: string
          region: string
          role: string
          site_id: string
          site_name: string
          site_postcode: string | null
          start_at: string
          status: string
        }
        Insert: {
          classification_id: string
          client_id: string
          client_name: string
          end_at: string
          job_id: string
          needed?: number
          refreshed_at?: string
          region: string
          role: string
          site_id: string
          site_name: string
          site_postcode?: string | null
          start_at: string
          status?: string
        }
        Update: {
          classification_id?: string
          client_id?: string
          client_name?: string
          end_at?: string
          job_id?: string
          needed?: number
          refreshed_at?: string
          region?: string
          role?: string
          site_id?: string
          site_name?: string
          site_postcode?: string | null
          start_at?: string
          status?: string
        }
        Relationships: []
      }
      sites: {
        Row: {
          name: string
          postcode: string | null
          region: string
          region_set_by: string | null
          site_id: string
        }
        Insert: {
          name: string
          postcode?: string | null
          region: string
          region_set_by?: string | null
          site_id: string
        }
        Update: {
          name?: string
          postcode?: string | null
          region?: string
          region_set_by?: string | null
          site_id?: string
        }
        Relationships: []
      }
      sync_runs: {
        Row: {
          error: string | null
          finished_at: string | null
          id: string
          ok: boolean
          rows_read: number
          source: string
          started_at: string
        }
        Insert: {
          error?: string | null
          finished_at?: string | null
          id?: string
          ok?: boolean
          rows_read?: number
          source: string
          started_at: string
        }
        Update: {
          error?: string | null
          finished_at?: string | null
          id?: string
          ok?: boolean
          rows_read?: number
          source?: string
          started_at?: string
        }
        Relationships: []
      }
      workers: {
        Row: {
          classification_ids: string[]
          first_name: string
          last_name: string
          lead: Json | null
          onboarding_pct: number | null
          onboarding_steps: string[]
          phone: string | null
          postcode: string | null
          rating: number | null
          refreshed_at: string
          region: string
          role_families: string[]
          source: string
          status: string | null
          suburb: string | null
          worker_id: string
        }
        Insert: {
          classification_ids?: string[]
          first_name: string
          last_name: string
          lead?: Json | null
          onboarding_pct?: number | null
          onboarding_steps?: string[]
          phone?: string | null
          postcode?: string | null
          rating?: number | null
          refreshed_at?: string
          region: string
          role_families?: string[]
          source: string
          status?: string | null
          suburb?: string | null
          worker_id: string
        }
        Update: {
          classification_ids?: string[]
          first_name?: string
          last_name?: string
          lead?: Json | null
          onboarding_pct?: number | null
          onboarding_steps?: string[]
          phone?: string | null
          postcode?: string | null
          rating?: number | null
          refreshed_at?: string
          region?: string
          role_families?: string[]
          source?: string
          status?: string | null
          suburb?: string | null
          worker_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_admin: { Args: never; Returns: boolean }
      is_invited: { Args: never; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
