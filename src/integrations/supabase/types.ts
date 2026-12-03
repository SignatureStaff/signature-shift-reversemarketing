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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
      candidate_consents: {
        Row: {
          candidate_id: string
          confirmed_at: string
          confirmed_by: string | null
          confirmed_by_name: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          confirmed_at?: string
          confirmed_by?: string | null
          confirmed_by_name?: string | null
          id?: string
        }
        Update: {
          candidate_id?: string
          confirmed_at?: string
          confirmed_by?: string | null
          confirmed_by_name?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidate_consents_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      candidate_do_not_contact: {
        Row: {
          aliases: string[]
          candidate_id: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          domain: string | null
          email: string | null
          id: string
          name: string
          note: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          candidate_id: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          domain?: string | null
          email?: string | null
          id?: string
          name: string
          note?: string | null
          type: string
        }
        Update: {
          aliases?: string[]
          candidate_id?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          domain?: string | null
          email?: string | null
          id?: string
          name?: string
          note?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidate_do_not_contact_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      candidate_profiles: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          candidate_id: string
          edited: Json | null
          extracted: Json | null
          generalised: boolean
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          candidate_id: string
          edited?: Json | null
          extracted?: Json | null
          generalised?: boolean
          summary?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          candidate_id?: string
          edited?: Json | null
          extracted?: Json | null
          generalised?: boolean
          summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "candidate_profiles_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      candidate_registration_consents: {
        Row: {
          accepted_at: string
          candidate_id: string
          ip: string | null
          other_roles: boolean
          text: string
          typed_name: string
          user_agent: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          candidate_id: string
          ip?: string | null
          other_roles: boolean
          text: string
          typed_name: string
          user_agent?: string | null
          version: number
        }
        Update: {
          accepted_at?: string
          candidate_id?: string
          ip?: string | null
          other_roles?: boolean
          text?: string
          typed_name?: string
          user_agent?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "candidate_registration_consents_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidate_registration_consents_version_fkey"
            columns: ["version"]
            isOneToOne: false
            referencedRelation: "registration_consent_versions"
            referencedColumns: ["version"]
          },
        ]
      }
      candidate_registration_files: {
        Row: {
          bucket: string
          candidate_id: string | null
          duration: number | null
          expiry: string | null
          mime: string
          name: string
          path: string
          size: number
          slot: string
          token_hash: string
          type: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          candidate_id?: string | null
          duration?: number | null
          expiry?: string | null
          mime: string
          name: string
          path: string
          size: number
          slot: string
          token_hash: string
          type: string
        }
        Update: {
          bucket?: string
          candidate_id?: string | null
          duration?: number | null
          expiry?: string | null
          mime?: string
          name?: string
          path?: string
          size?: number
          slot?: string
          token_hash?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidate_registration_files_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "candidate_registration_files_token_hash_fkey"
            columns: ["token_hash"]
            isOneToOne: false
            referencedRelation: "registration_upload_sessions"
            referencedColumns: ["token_hash"]
          },
        ]
      }
      candidate_registrations: {
        Row: {
          answers: NonNullable<Json>
          candidate_id: string
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          answers: NonNullable<Json>
          candidate_id: string
          submitted_at?: string
        }
        Update: {
          answers?: NonNullable<Json>
          candidate_id?: string
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidate_registrations_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      candidates: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string | null
          email: string | null
          first_name: string
          id: string
          phone: string | null
          resume_path: string | null
          source: string
          status: string
          surname: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          email?: string | null
          first_name: string
          id?: string
          phone?: string | null
          resume_path?: string | null
          source?: string
          status?: string
          surname?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          email?: string | null
          first_name?: string
          id?: string
          phone?: string | null
          resume_path?: string | null
          source?: string
          status?: string
          surname?: string | null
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
        ComputedFields: never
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
      employer_search_runs: {
        Row: {
          candidate_id: string
          claude_excluded: number
          contacts_excluded: number
          created_at: string
          created_by: string | null
          created_by_name: string | null
          employers_added: number
          employers_excluded: number
          id: string
          needs_contact: number
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          claude_excluded?: number
          contacts_excluded?: number
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          employers_added?: number
          employers_excluded?: number
          id?: string
          needs_contact?: number
        }
        Update: {
          candidate_id?: string
          claude_excluded?: number
          contacts_excluded?: number
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          employers_added?: number
          employers_excluded?: number
          id?: string
          needs_contact?: number
        }
        Relationships: [
          {
            foreignKeyName: "employer_search_runs_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      employers: {
        Row: {
          ad_url: string | null
          adzuna_job_id: string | null
          created_at: string
          created_by: string | null
          id: string
          job_title: string | null
          location: string | null
          name: string
          notes: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          ad_url?: string | null
          adzuna_job_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          job_title?: string | null
          location?: string | null
          name: string
          notes?: string | null
          source?: string
        }
        Update: {
          ad_url?: string | null
          adzuna_job_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          job_title?: string | null
          location?: string | null
          name?: string
          notes?: string | null
          source?: string
        }
        Relationships: []
      }
      favourites: {
        Row: {
          client_id: string
          worker_id: string
        }
        ComputedFields: never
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
        ComputedFields: never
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
      match_contacts: {
        Row: {
          email: string | null
          employer_url: string | null
          first_name: string | null
          is_existing_client: boolean
          last_name: string | null
          match_id: string
          personalisation_note: string | null
          personalisation_source_url: string | null
          review_flags: string[]
          role: string | null
          source_url: string | null
          updated_at: string
          updated_by: string | null
          verified_current: boolean
        }
        ComputedFields: never
        Insert: {
          email?: string | null
          employer_url?: string | null
          first_name?: string | null
          is_existing_client?: boolean
          last_name?: string | null
          match_id: string
          personalisation_note?: string | null
          personalisation_source_url?: string | null
          review_flags?: string[]
          role?: string | null
          source_url?: string | null
          updated_at?: string
          updated_by?: string | null
          verified_current?: boolean
        }
        Update: {
          email?: string | null
          employer_url?: string | null
          first_name?: string | null
          is_existing_client?: boolean
          last_name?: string | null
          match_id?: string
          personalisation_note?: string | null
          personalisation_source_url?: string | null
          review_flags?: string[]
          role?: string | null
          source_url?: string | null
          updated_at?: string
          updated_by?: string | null
          verified_current?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "match_contacts_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          candidate_id: string
          created_at: string
          employer_id: string
          fit_reason: string | null
          fit_score: number | null
          id: string
          status: string
          status_updated_at: string | null
          status_updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          created_at?: string
          employer_id: string
          fit_reason?: string | null
          fit_score?: number | null
          id?: string
          status?: string
          status_updated_at?: string | null
          status_updated_by?: string | null
        }
        Update: {
          candidate_id?: string
          created_at?: string
          employer_id?: string
          fit_reason?: string | null
          fit_score?: number | null
          id?: string
          status?: string
          status_updated_at?: string | null
          status_updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
        ]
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
        ComputedFields: never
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
      outreach_drafts: {
        Row: {
          body: string | null
          edited_at: string | null
          edited_by: string | null
          generated_at: string
          id: string
          match_id: string
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          edited_at?: string | null
          edited_by?: string | null
          generated_at?: string
          id?: string
          match_id: string
          subject?: string | null
        }
        Update: {
          body?: string | null
          edited_at?: string | null
          edited_by?: string | null
          generated_at?: string
          id?: string
          match_id?: string
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "outreach_drafts_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_links: {
        Row: {
          activated_at: string | null
          active: boolean
          candidate_id: string
          deactivated_at: string | null
          details: Json | null
          first_name: string
          headline: string | null
          summary: string
          token: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          active?: boolean
          candidate_id: string
          deactivated_at?: string | null
          details?: Json | null
          first_name: string
          headline?: string | null
          summary: string
          token: string
        }
        Update: {
          activated_at?: string | null
          active?: boolean
          candidate_id?: string
          deactivated_at?: string | null
          details?: Json | null
          first_name?: string
          headline?: string | null
          summary?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_links_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      registration_consent_versions: {
        Row: {
          created_at: string
          privacy_url: string
          text: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          privacy_url: string
          text: string
          version?: number
        }
        Update: {
          created_at?: string
          privacy_url?: string
          text?: string
          version?: number
        }
        Relationships: []
      }
      registration_submission_limits: {
        Row: {
          attempts: number
          ip: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempts: number
          ip: string
          window_started_at: string
        }
        Update: {
          attempts?: number
          ip?: string
          window_started_at?: string
        }
        Relationships: []
      }
      registration_upload_sessions: {
        Row: {
          accepted_at: string
          candidate_id: string | null
          consent_version: number
          expires_at: string
          ip: string
          other_roles: boolean
          token_hash: string
          typed_name: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          candidate_id?: string | null
          consent_version: number
          expires_at?: string
          ip: string
          other_roles: boolean
          token_hash: string
          typed_name: string
          user_agent?: string | null
        }
        Update: {
          accepted_at?: string
          candidate_id?: string | null
          consent_version?: number
          expires_at?: string
          ip?: string
          other_roles?: boolean
          token_hash?: string
          typed_name?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "registration_upload_sessions_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_upload_sessions_consent_version_fkey"
            columns: ["consent_version"]
            isOneToOne: false
            referencedRelation: "registration_consent_versions"
            referencedColumns: ["version"]
          },
        ]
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_invited: { Args: Record<PropertyKey, never>; Returns: boolean }
      registration_normalise_company: { Args: { v: string }; Returns: string }
      registration_save_consent: {
        Args: { p_text: string; p_url: string }
        Returns: number
      }
      registration_start: {
        Args: {
          p_agent: string
          p_hash: string
          p_ip: string
          p_name: string
          p_other: boolean
          p_version: number
        }
        Returns: boolean
      }
      registration_submit: {
        Args: { p_answers: Json; p_hash: string; p_slots: string[] }
        Returns: boolean
      }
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
