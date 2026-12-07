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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      admin_email_allowlist: {
        Row: {
          email: string
        }
        ComputedFields: never
        Insert: {
          email: string
        }
        Update: {
          email?: string
        }
        Relationships: []
      }
      games: {
        Row: {
          accent_color: string
          actif: boolean
          created_at: string
          description: string
          icone: string
          id: string
          max_players: number
          min_stake: number
          mode: string
          nom: string
          slug: string
          sort_order: number
          temporarily_unavailable: boolean
          url_html: string
          win_reward_label: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          actif?: boolean
          created_at?: string
          description?: string
          icone?: string
          id?: string
          max_players?: number
          min_stake?: number
          mode?: string
          nom: string
          slug: string
          sort_order?: number
          temporarily_unavailable?: boolean
          url_html: string
          win_reward_label?: string
        }
        Update: {
          accent_color?: string
          actif?: boolean
          created_at?: string
          description?: string
          icone?: string
          id?: string
          max_players?: number
          min_stake?: number
          mode?: string
          nom?: string
          slug?: string
          sort_order?: number
          temporarily_unavailable?: boolean
          url_html?: string
          win_reward_label?: string
        }
        Relationships: []
      }
      leaderboard: {
        Row: {
          game_id: string
          id: string
          matches_count: number
          points: number
          recorded_at: string
          user_id: string
          wins: number
        }
        ComputedFields: never
        Insert: {
          game_id: string
          id?: string
          matches_count?: number
          points?: number
          recorded_at?: string
          user_id: string
          wins?: number
        }
        Update: {
          game_id?: string
          id?: string
          matches_count?: number
          points?: number
          recorded_at?: string
          user_id?: string
          wins?: number
        }
        Relationships: [
          {
            foreignKeyName: "leaderboard_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leaderboard_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leaderboard_bots: {
        Row: {
          activity_tier: string
          avatar_url: string | null
          bot_id: string
          created_at: string
          game_id: string
          id: string
          is_active: boolean
          matches_count: number
          points: number
          username: string
          wins: number
        }
        ComputedFields: never
        Insert: {
          activity_tier?: string
          avatar_url?: string | null
          bot_id: string
          created_at?: string
          game_id: string
          id?: string
          is_active?: boolean
          matches_count?: number
          points?: number
          username: string
          wins?: number
        }
        Update: {
          activity_tier?: string
          avatar_url?: string | null
          bot_id?: string
          created_at?: string
          game_id?: string
          id?: string
          is_active?: boolean
          matches_count?: number
          points?: number
          username?: string
          wins?: number
        }
        Relationships: [
          {
            foreignKeyName: "leaderboard_bots_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          created_at: string
          game_id: string
          id: string
          metadata: NonNullable<Json>
          participant_ids: string[]
          player1_id: string
          player2_id: string | null
          result: string
          room_id: string | null
          score_p1: number
          score_p2: number
          winner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          game_id: string
          id?: string
          metadata?: NonNullable<Json>
          participant_ids?: string[]
          player1_id: string
          player2_id?: string | null
          result: string
          room_id?: string | null
          score_p1?: number
          score_p2?: number
          winner_id?: string | null
        }
        Update: {
          created_at?: string
          game_id?: string
          id?: string
          metadata?: NonNullable<Json>
          participant_ids?: string[]
          player1_id?: string
          player2_id?: string | null
          result?: string
          room_id?: string | null
          score_p1?: number
          score_p2?: number
          winner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player1_id_fkey"
            columns: ["player1_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player2_id_fkey"
            columns: ["player2_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_winner_id_fkey"
            columns: ["winner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      moves: {
        Row: {
          coup_json: NonNullable<Json>
          created_at: string
          id: string
          joueur: string
          numero: number
          room_id: string
        }
        ComputedFields: never
        Insert: {
          coup_json: NonNullable<Json>
          created_at?: string
          id?: string
          joueur: string
          numero: number
          room_id: string
        }
        Update: {
          coup_json?: NonNullable<Json>
          created_at?: string
          id?: string
          joueur?: string
          numero?: number
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "moves_joueur_fkey"
            columns: ["joueur"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moves_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          balance: number
          created_at: string
          games_played: number
          haptics_enabled: boolean
          id: string
          phone: string | null
          sound_enabled: boolean
          updated_at: string
          username: string
          wins: number
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          balance?: number
          created_at?: string
          games_played?: number
          haptics_enabled?: boolean
          id: string
          phone?: string | null
          sound_enabled?: boolean
          updated_at?: string
          username?: string
          wins?: number
        }
        Update: {
          avatar_url?: string | null
          balance?: number
          created_at?: string
          games_played?: number
          haptics_enabled?: boolean
          id?: string
          phone?: string | null
          sound_enabled?: boolean
          updated_at?: string
          username?: string
          wins?: number
        }
        Relationships: []
      }
      rooms: {
        Row: {
          created_at: string
          draw_offered_by: string | null
          end_reason: string | null
          etat_json: NonNullable<Json>
          game_id: string
          id: string
          invite_code: string
          is_public: boolean
          joueur1: string
          joueur2: string | null
          max_players: number
          payout_ar: number
          payout_settled: boolean
          player_ids: string[]
          player_seen_at: NonNullable<Json>
          player1_seen_at: string
          player2_seen_at: string | null
          stake: number
          statut: string
          tour_actuel: string | null
          turn_deadline: string | null
          turn_seconds: number
          updated_at: string
          winner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          draw_offered_by?: string | null
          end_reason?: string | null
          etat_json?: NonNullable<Json>
          game_id: string
          id?: string
          invite_code: string
          is_public?: boolean
          joueur1: string
          joueur2?: string | null
          max_players?: number
          payout_ar?: number
          payout_settled?: boolean
          player_ids?: string[]
          player_seen_at?: NonNullable<Json>
          player1_seen_at?: string
          player2_seen_at?: string | null
          stake?: number
          statut?: string
          tour_actuel?: string | null
          turn_deadline?: string | null
          turn_seconds?: number
          updated_at?: string
          winner_id?: string | null
        }
        Update: {
          created_at?: string
          draw_offered_by?: string | null
          end_reason?: string | null
          etat_json?: NonNullable<Json>
          game_id?: string
          id?: string
          invite_code?: string
          is_public?: boolean
          joueur1?: string
          joueur2?: string | null
          max_players?: number
          payout_ar?: number
          payout_settled?: boolean
          player_ids?: string[]
          player_seen_at?: NonNullable<Json>
          player1_seen_at?: string
          player2_seen_at?: string | null
          stake?: number
          statut?: string
          tour_actuel?: string | null
          turn_deadline?: string | null
          turn_seconds?: number
          updated_at?: string
          winner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rooms_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rooms_joueur1_fkey"
            columns: ["joueur1"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rooms_joueur2_fkey"
            columns: ["joueur2"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rooms_winner_id_fkey"
            columns: ["winner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      solo_sessions: {
        Row: {
          completed_at: string | null
          created_at: string
          game_id: string
          id: string
          score: number
          state_json: NonNullable<Json>
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          game_id: string
          id?: string
          score?: number
          state_json?: NonNullable<Json>
          status?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          game_id?: string
          id?: string
          score?: number
          state_json?: NonNullable<Json>
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "solo_sessions_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solo_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          admin_note: string | null
          amount: number
          created_at: string
          id: string
          phone: string | null
          provider: string | null
          reference: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          statut: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          amount: number
          created_at?: string
          id?: string
          phone?: string | null
          provider?: string | null
          reference?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          statut?: string
          type: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          amount?: number
          created_at?: string
          id?: string
          phone?: string | null
          provider?: string | null
          reference?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          statut?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      commit_room_payload: {
        Args: { p_expected: Json; p_room: string; p_step: Json; p_user: string }
        Returns: {
          created_at: string
          draw_offered_by: string | null
          end_reason: string | null
          etat_json: NonNullable<Json>
          game_id: string
          id: string
          invite_code: string
          is_public: boolean
          joueur1: string
          joueur2: string | null
          max_players: number
          payout_ar: number
          payout_settled: boolean
          player_ids: string[]
          player_seen_at: NonNullable<Json>
          player1_seen_at: string
          player2_seen_at: string | null
          stake: number
          statut: string
          tour_actuel: string | null
          turn_deadline: string | null
          turn_seconds: number
          updated_at: string
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "rooms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      commit_room_step: {
        Args: {
          p_expected: Json
          p_finished: boolean
          p_next: string
          p_reason: string
          p_record: Json
          p_room: string
          p_state: Json
          p_user: string
          p_winner: string
        }
        Returns: {
          created_at: string
          draw_offered_by: string | null
          end_reason: string | null
          etat_json: NonNullable<Json>
          game_id: string
          id: string
          invite_code: string
          is_public: boolean
          joueur1: string
          joueur2: string | null
          max_players: number
          payout_ar: number
          payout_settled: boolean
          player_ids: string[]
          player_seen_at: NonNullable<Json>
          player1_seen_at: string
          player2_seen_at: string | null
          stake: number
          statut: string
          tour_actuel: string | null
          turn_deadline: string | null
          turn_seconds: number
          updated_at: string
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "rooms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      control_staked_room: {
        Args: { p_action: string; p_room: string; p_user: string }
        Returns: {
          created_at: string
          draw_offered_by: string | null
          end_reason: string | null
          etat_json: NonNullable<Json>
          game_id: string
          id: string
          invite_code: string
          is_public: boolean
          joueur1: string
          joueur2: string | null
          max_players: number
          payout_ar: number
          payout_settled: boolean
          player_ids: string[]
          player_seen_at: NonNullable<Json>
          player1_seen_at: string
          player2_seen_at: string | null
          stake: number
          statut: string
          tour_actuel: string | null
          turn_deadline: string | null
          turn_seconds: number
          updated_at: string
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "rooms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_staked_room: {
        Args: {
          p_code: string
          p_game: string
          p_payout: number
          p_public: boolean
          p_seconds: number
          p_stake: number
          p_user: string
        }
        Returns: {
          created_at: string
          draw_offered_by: string | null
          end_reason: string | null
          etat_json: NonNullable<Json>
          game_id: string
          id: string
          invite_code: string
          is_public: boolean
          joueur1: string
          joueur2: string | null
          max_players: number
          payout_ar: number
          payout_settled: boolean
          player_ids: string[]
          player_seen_at: NonNullable<Json>
          player1_seen_at: string
          player2_seen_at: string | null
          stake: number
          statut: string
          tour_actuel: string | null
          turn_deadline: string | null
          turn_seconds: number
          updated_at: string
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "rooms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      finish_room_economy: { Args: { p_room: string }; Returns: undefined }
      get_leaderboard: {
        Args: { p_game_id?: string; p_period?: string }
        Returns: {
          avatar_url: string
          rank: number
          total_matches: number
          total_points: number
          total_wins: number
          user_id: string
          username: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      join_staked_room: {
        Args: {
          p_expected: string[]
          p_room: string
          p_state: Json
          p_user: string
        }
        Returns: {
          created_at: string
          draw_offered_by: string | null
          end_reason: string | null
          etat_json: NonNullable<Json>
          game_id: string
          id: string
          invite_code: string
          is_public: boolean
          joueur1: string
          joueur2: string | null
          max_players: number
          payout_ar: number
          payout_settled: boolean
          player_ids: string[]
          player_seen_at: NonNullable<Json>
          player1_seen_at: string
          player2_seen_at: string | null
          stake: number
          statut: string
          tour_actuel: string | null
          turn_deadline: string | null
          turn_seconds: number
          updated_at: string
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "rooms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      request_wallet_operation: {
        Args: {
          p_amount: number
          p_kind: string
          p_phone: string
          p_provider: string
          p_reference: string
          p_user: string
        }
        Returns: {
          admin_note: string | null
          amount: number
          created_at: string
          id: string
          phone: string | null
          provider: string | null
          reference: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          statut: string
          type: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      review_wallet_operation: {
        Args: {
          p_admin: string
          p_decision: string
          p_note?: string
          p_transaction: string
        }
        Returns: {
          admin_note: string | null
          amount: number
          created_at: string
          id: string
          phone: string | null
          provider: string | null
          reference: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          statut: string
          type: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
