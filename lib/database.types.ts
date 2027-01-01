export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      account_deletions: {
        Row: {
          account_id: string;
          admin_id: string | null;
          failed_step: string | null;
          finished_at: string | null;
          order_ids: string[];
          started_at: string;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          admin_id?: string | null;
          failed_step?: string | null;
          finished_at?: string | null;
          order_ids?: string[];
          started_at?: string;
          state?: string;
        };
        Update: {
          account_id?: string;
          admin_id?: string | null;
          failed_step?: string | null;
          finished_at?: string | null;
          order_ids?: string[];
          started_at?: string;
          state?: string;
        };
        Relationships: [];
      };
      account_login_events: {
        Row: {
          address_hash: string | null;
          country: string | null;
          id: number;
          method: string;
          network_number: number | null;
          occurred_at: string;
          user_agent: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          address_hash?: string | null;
          country?: string | null;
          id?: never;
          method: string;
          network_number?: number | null;
          occurred_at?: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          address_hash?: string | null;
          country?: string | null;
          id?: never;
          method?: string;
          network_number?: number | null;
          occurred_at?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      account_signup_records: {
        Row: {
          cap_refusals: number;
          created_at: string;
          distinct_leagues: number;
          email_disposable: boolean | null;
          email_domain: string | null;
          last_league_view_at: string | null;
          last_login_address_hash: string | null;
          last_login_at: string | null;
          last_login_country: string | null;
          last_login_method: string | null;
          last_login_network_number: number | null;
          league_ids_seen: string[];
          league_views_first_day: number;
          league_views_total: number;
          login_count: number;
          same_address_accounts_24h: number | null;
          same_network_accounts_24h: number | null;
          seconds_to_submit: number | null;
          signup_address_hash: string | null;
          signup_at: string;
          signup_country: string | null;
          signup_method: string;
          signup_network_number: number | null;
          signup_user_agent: string | null;
          suspended_at: string | null;
          suspended_by: string | null;
          suspended_reason: string | null;
          trap_filled: boolean | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          cap_refusals?: number;
          created_at?: string;
          distinct_leagues?: number;
          email_disposable?: boolean | null;
          email_domain?: string | null;
          last_league_view_at?: string | null;
          last_login_address_hash?: string | null;
          last_login_at?: string | null;
          last_login_country?: string | null;
          last_login_method?: string | null;
          last_login_network_number?: number | null;
          league_ids_seen?: string[];
          league_views_first_day?: number;
          league_views_total?: number;
          login_count?: number;
          same_address_accounts_24h?: number | null;
          same_network_accounts_24h?: number | null;
          seconds_to_submit?: number | null;
          signup_address_hash?: string | null;
          signup_at: string;
          signup_country?: string | null;
          signup_method?: string;
          signup_network_number?: number | null;
          signup_user_agent?: string | null;
          suspended_at?: string | null;
          suspended_by?: string | null;
          suspended_reason?: string | null;
          trap_filled?: boolean | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          cap_refusals?: number;
          created_at?: string;
          distinct_leagues?: number;
          email_disposable?: boolean | null;
          email_domain?: string | null;
          last_league_view_at?: string | null;
          last_login_address_hash?: string | null;
          last_login_at?: string | null;
          last_login_country?: string | null;
          last_login_method?: string | null;
          last_login_network_number?: number | null;
          league_ids_seen?: string[];
          league_views_first_day?: number;
          league_views_total?: number;
          login_count?: number;
          same_address_accounts_24h?: number | null;
          same_network_accounts_24h?: number | null;
          seconds_to_submit?: number | null;
          signup_address_hash?: string | null;
          signup_at?: string;
          signup_country?: string | null;
          signup_method?: string;
          signup_network_number?: number | null;
          signup_user_agent?: string | null;
          suspended_at?: string | null;
          suspended_by?: string | null;
          suspended_reason?: string | null;
          trap_filled?: boolean | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      account_suspension_log: {
        Row: {
          action: string;
          admin_user_id: string | null;
          created_at: string;
          id: string;
          reason: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          admin_user_id?: string | null;
          created_at?: string;
          id?: string;
          reason?: string | null;
          user_id: string;
        };
        Update: {
          action?: string;
          admin_user_id?: string | null;
          created_at?: string;
          id?: string;
          reason?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      article_players: {
        Row: {
          article_id: string;
          player_id: string;
        };
        ComputedFields: never;
        Insert: {
          article_id: string;
          player_id: string;
        };
        Update: {
          article_id?: string;
          player_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "article_players_article_id_fkey";
            columns: ["article_id"];
            isOneToOne: false;
            referencedRelation: "articles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "article_players_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      article_revisions: {
        Row: {
          article_id: string;
          category_id: string | null;
          change_summary: string | null;
          content_md: string | null;
          created_at: string;
          id: string;
          revision_number: number;
          source_ingestion_id: string | null;
          tags: string[] | null;
          title: string | null;
        };
        ComputedFields: never;
        Insert: {
          article_id: string;
          category_id?: string | null;
          change_summary?: string | null;
          content_md?: string | null;
          created_at?: string;
          id?: string;
          revision_number: number;
          source_ingestion_id?: string | null;
          tags?: string[] | null;
          title?: string | null;
        };
        Update: {
          article_id?: string;
          category_id?: string | null;
          change_summary?: string | null;
          content_md?: string | null;
          created_at?: string;
          id?: string;
          revision_number?: number;
          source_ingestion_id?: string | null;
          tags?: string[] | null;
          title?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "article_revisions_article_id_fkey";
            columns: ["article_id"];
            isOneToOne: false;
            referencedRelation: "articles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "article_revisions_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "news_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "article_revisions_source_ingestion_id_fkey";
            columns: ["source_ingestion_id"];
            isOneToOne: false;
            referencedRelation: "news_ingestions";
            referencedColumns: ["id"];
          },
        ];
      };
      article_teams: {
        Row: {
          article_id: string;
          team_id: string;
        };
        ComputedFields: never;
        Insert: {
          article_id: string;
          team_id: string;
        };
        Update: {
          article_id?: string;
          team_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "article_teams_article_id_fkey";
            columns: ["article_id"];
            isOneToOne: false;
            referencedRelation: "articles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "article_teams_team_id_fkey";
            columns: ["team_id"];
            isOneToOne: false;
            referencedRelation: "nfl_teams";
            referencedColumns: ["id"];
          },
        ];
      };
      articles: {
        Row: {
          article_type: string;
          author_id: string | null;
          canonical_url: string | null;
          category_id: string | null;
          content_md: string | null;
          created_at: string;
          event_key: string | null;
          format_config_id: string | null;
          id: string;
          last_updated: string;
          meta_description: string | null;
          metadata: NonNullable<Json>;
          origin: string;
          published_at: string | null;
          schema_jsonld: Json | null;
          season: number | null;
          slug: string;
          status: string;
          tags: string[];
          title: string;
          tl_dr: string | null;
          view_count: number;
          week: number | null;
        };
        ComputedFields: never;
        Insert: {
          article_type: string;
          author_id?: string | null;
          canonical_url?: string | null;
          category_id?: string | null;
          content_md?: string | null;
          created_at?: string;
          event_key?: string | null;
          format_config_id?: string | null;
          id?: string;
          last_updated?: string;
          meta_description?: string | null;
          metadata?: NonNullable<Json>;
          origin?: string;
          published_at?: string | null;
          schema_jsonld?: Json | null;
          season?: number | null;
          slug: string;
          status?: string;
          tags?: string[];
          title: string;
          tl_dr?: string | null;
          view_count?: number;
          week?: number | null;
        };
        Update: {
          article_type?: string;
          author_id?: string | null;
          canonical_url?: string | null;
          category_id?: string | null;
          content_md?: string | null;
          created_at?: string;
          event_key?: string | null;
          format_config_id?: string | null;
          id?: string;
          last_updated?: string;
          meta_description?: string | null;
          metadata?: NonNullable<Json>;
          origin?: string;
          published_at?: string | null;
          schema_jsonld?: Json | null;
          season?: number | null;
          slug?: string;
          status?: string;
          tags?: string[];
          title?: string;
          tl_dr?: string | null;
          view_count?: number;
          week?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "articles_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "news_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "articles_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_ai_cache: {
        Row: {
          adjustment_pct: number;
          confidence: number;
          created_at: string;
          input_hash: string;
          model: string;
          player_id: string | null;
          rationale: string | null;
        };
        ComputedFields: never;
        Insert: {
          adjustment_pct: number;
          confidence: number;
          created_at?: string;
          input_hash: string;
          model: string;
          player_id?: string | null;
          rationale?: string | null;
        };
        Update: {
          adjustment_pct?: number;
          confidence?: number;
          created_at?: string;
          input_hash?: string;
          model?: string;
          player_id?: string | null;
          rationale?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "beacon_ai_cache_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_brief_health: {
        Row: {
          component: string;
          consecutive_failures: number;
          error_detail: string | null;
          error_kind: string | null;
          failing_since: string | null;
          http_status: number | null;
          last_alert_at: string | null;
          last_probe_at: string | null;
          last_success_at: string | null;
          status: string;
          suppressed_alerts: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          component: string;
          consecutive_failures?: number;
          error_detail?: string | null;
          error_kind?: string | null;
          failing_since?: string | null;
          http_status?: number | null;
          last_alert_at?: string | null;
          last_probe_at?: string | null;
          last_success_at?: string | null;
          status?: string;
          suppressed_alerts?: number;
          updated_at?: string;
        };
        Update: {
          component?: string;
          consecutive_failures?: number;
          error_detail?: string | null;
          error_kind?: string | null;
          failing_since?: string | null;
          http_status?: number | null;
          last_alert_at?: string | null;
          last_probe_at?: string | null;
          last_success_at?: string | null;
          status?: string;
          suppressed_alerts?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      beacon_brief_logs: {
        Row: {
          created_at: string;
          duration_ms: number | null;
          id: string;
          ingestion_id: string | null;
          level: string;
          message: string | null;
          model: string | null;
          request_payload: Json | null;
          response_payload: Json | null;
          source_id: string | null;
          stage: string;
          token_usage: Json | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          duration_ms?: number | null;
          id?: string;
          ingestion_id?: string | null;
          level?: string;
          message?: string | null;
          model?: string | null;
          request_payload?: Json | null;
          response_payload?: Json | null;
          source_id?: string | null;
          stage: string;
          token_usage?: Json | null;
        };
        Update: {
          created_at?: string;
          duration_ms?: number | null;
          id?: string;
          ingestion_id?: string | null;
          level?: string;
          message?: string | null;
          model?: string | null;
          request_payload?: Json | null;
          response_payload?: Json | null;
          source_id?: string | null;
          stage?: string;
          token_usage?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "beacon_brief_logs_ingestion_id_fkey";
            columns: ["ingestion_id"];
            isOneToOne: false;
            referencedRelation: "news_ingestions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "beacon_brief_logs_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "news_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_brief_moderation: {
        Row: {
          article_id: string | null;
          candidates: NonNullable<Json>;
          created_at: string;
          detail: NonNullable<Json>;
          id: string;
          ingestion_id: string | null;
          queue_job_id: string | null;
          raw_name: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          status: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          article_id?: string | null;
          candidates?: NonNullable<Json>;
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          ingestion_id?: string | null;
          queue_job_id?: string | null;
          raw_name?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          type?: string;
        };
        Update: {
          article_id?: string | null;
          candidates?: NonNullable<Json>;
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          ingestion_id?: string | null;
          queue_job_id?: string | null;
          raw_name?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "beacon_brief_moderation_article_id_fkey";
            columns: ["article_id"];
            isOneToOne: false;
            referencedRelation: "articles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "beacon_brief_moderation_ingestion_id_fkey";
            columns: ["ingestion_id"];
            isOneToOne: false;
            referencedRelation: "news_ingestions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "beacon_brief_moderation_queue_job_id_fkey";
            columns: ["queue_job_id"];
            isOneToOne: false;
            referencedRelation: "beacon_brief_queue";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_brief_queue: {
        Row: {
          attempts: number;
          created_at: string;
          id: string;
          job_type: string;
          last_error: string | null;
          payload: NonNullable<Json>;
          run_after: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          created_at?: string;
          id?: string;
          job_type: string;
          last_error?: string | null;
          payload?: NonNullable<Json>;
          run_after?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          id?: string;
          job_type?: string;
          last_error?: string | null;
          payload?: NonNullable<Json>;
          run_after?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      beacon_custom_formats: {
        Row: {
          created_at: string;
          created_by: string;
          descriptor: NonNullable<Json>;
          descriptor_hash: string;
          id: string;
          label: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          descriptor: NonNullable<Json>;
          descriptor_hash: string;
          id?: string;
          label?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          descriptor?: NonNullable<Json>;
          descriptor_hash?: string;
          id?: string;
          label?: string | null;
        };
        Relationships: [];
      };
      beacon_custom_value_cache: {
        Row: {
          computed_at: string;
          descriptor_hash: string;
          payload: NonNullable<Json>;
          run_id: string;
          source_slug: string;
        };
        ComputedFields: never;
        Insert: {
          computed_at?: string;
          descriptor_hash: string;
          payload: NonNullable<Json>;
          run_id: string;
          source_slug: string;
        };
        Update: {
          computed_at?: string;
          descriptor_hash?: string;
          payload?: NonNullable<Json>;
          run_id?: string;
          source_slug?: string;
        };
        Relationships: [];
      };
      beacon_format_status: {
        Row: {
          baseline_format_config_id: string | null;
          format_config_id: string;
          is_placeholder: boolean;
          note: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          baseline_format_config_id?: string | null;
          format_config_id: string;
          is_placeholder?: boolean;
          note?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          baseline_format_config_id?: string | null;
          format_config_id?: string;
          is_placeholder?: boolean;
          note?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "beacon_format_status_baseline_format_config_id_fkey";
            columns: ["baseline_format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "beacon_format_status_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: true;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_manual_signals: {
        Row: {
          adjustment_type: string;
          created_at: string;
          created_by: string | null;
          decay_days: number | null;
          expires_at: string | null;
          format_config_id: string | null;
          id: string;
          is_active: boolean;
          magnitude: number;
          pick_position: string | null;
          pick_round: number | null;
          pick_season: number | null;
          player_id: string | null;
          reason: string | null;
          silent: boolean;
          target: string;
        };
        ComputedFields: never;
        Insert: {
          adjustment_type: string;
          created_at?: string;
          created_by?: string | null;
          decay_days?: number | null;
          expires_at?: string | null;
          format_config_id?: string | null;
          id?: string;
          is_active?: boolean;
          magnitude: number;
          pick_position?: string | null;
          pick_round?: number | null;
          pick_season?: number | null;
          player_id?: string | null;
          reason?: string | null;
          silent?: boolean;
          target: string;
        };
        Update: {
          adjustment_type?: string;
          created_at?: string;
          created_by?: string | null;
          decay_days?: number | null;
          expires_at?: string | null;
          format_config_id?: string | null;
          id?: string;
          is_active?: boolean;
          magnitude?: number;
          pick_position?: string | null;
          pick_round?: number | null;
          pick_season?: number | null;
          player_id?: string | null;
          reason?: string | null;
          silent?: boolean;
          target?: string;
        };
        Relationships: [
          {
            foreignKeyName: "beacon_manual_signals_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "beacon_manual_signals_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_reference_versions: {
        Row: {
          activated_at: string | null;
          created_by: string | null;
          diagnostics: NonNullable<Json>;
          expected_sources: string[];
          format_config_id: string;
          generated_at: string;
          id: string;
          notes: string | null;
          shared_player_count: number;
          status: string;
          superseded_at: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          activated_at?: string | null;
          created_by?: string | null;
          diagnostics?: NonNullable<Json>;
          expected_sources?: string[];
          format_config_id: string;
          generated_at?: string;
          id?: string;
          notes?: string | null;
          shared_player_count: number;
          status?: string;
          superseded_at?: string | null;
          version: number;
        };
        Update: {
          activated_at?: string | null;
          created_by?: string | null;
          diagnostics?: NonNullable<Json>;
          expected_sources?: string[];
          format_config_id?: string;
          generated_at?: string;
          id?: string;
          notes?: string | null;
          shared_player_count?: number;
          status?: string;
          superseded_at?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "beacon_reference_versions_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_settings: {
        Row: {
          category: string;
          description: string | null;
          key: string;
          label: string;
          updated_at: string;
          updated_by: string | null;
          value: NonNullable<Json>;
          value_type: string;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          description?: string | null;
          key: string;
          label: string;
          updated_at?: string;
          updated_by?: string | null;
          value: NonNullable<Json>;
          value_type: string;
        };
        Update: {
          category?: string;
          description?: string | null;
          key?: string;
          label?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
          value_type?: string;
        };
        Relationships: [];
      };
      beacon_signal_weights: {
        Row: {
          confidence_cap: number;
          id: string;
          is_enabled: boolean;
          params: NonNullable<Json>;
          signal_type: string;
          source_slug: string | null;
          updated_at: string;
          updated_by: string | null;
          weight: number;
        };
        ComputedFields: never;
        Insert: {
          confidence_cap?: number;
          id?: string;
          is_enabled?: boolean;
          params?: NonNullable<Json>;
          signal_type: string;
          source_slug?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          weight?: number;
        };
        Update: {
          confidence_cap?: number;
          id?: string;
          is_enabled?: boolean;
          params?: NonNullable<Json>;
          signal_type?: string;
          source_slug?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          weight?: number;
        };
        Relationships: [];
      };
      beacon_stat_profiles: {
        Row: {
          components: NonNullable<Json>;
          games: number | null;
          player_id: string;
          recency: Json | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          components?: NonNullable<Json>;
          games?: number | null;
          player_id: string;
          recency?: Json | null;
          updated_at?: string;
        };
        Update: {
          components?: NonNullable<Json>;
          games?: number | null;
          player_id?: string;
          recency?: Json | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "beacon_stat_profiles_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: true;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_value_bands: {
        Row: {
          ceiling: number;
          floor: number;
          format_config_id: string | null;
          id: string;
          position: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          ceiling: number;
          floor: number;
          format_config_id?: string | null;
          id?: string;
          position: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          ceiling?: number;
          floor?: number;
          format_config_id?: string | null;
          id?: string;
          position?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "beacon_value_bands_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_value_references: {
        Row: {
          player_id: string;
          reference_scaled: number;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          player_id: string;
          reference_scaled: number;
          version_id: string;
        };
        Update: {
          player_id?: string;
          reference_scaled?: number;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "beacon_value_references_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "beacon_value_references_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "beacon_reference_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      beacon_value_runs: {
        Row: {
          ai_calls: number | null;
          error: string | null;
          factor_saturated: number | null;
          finished_at: string | null;
          id: string;
          notes: string | null;
          players_processed: number | null;
          rows_written: number | null;
          skipped_no_signal: number | null;
          source_freshness: Json | null;
          started_at: string;
          status: string;
          weights_snapshot: Json | null;
        };
        ComputedFields: never;
        Insert: {
          ai_calls?: number | null;
          error?: string | null;
          factor_saturated?: number | null;
          finished_at?: string | null;
          id?: string;
          notes?: string | null;
          players_processed?: number | null;
          rows_written?: number | null;
          skipped_no_signal?: number | null;
          source_freshness?: Json | null;
          started_at?: string;
          status?: string;
          weights_snapshot?: Json | null;
        };
        Update: {
          ai_calls?: number | null;
          error?: string | null;
          factor_saturated?: number | null;
          finished_at?: string | null;
          id?: string;
          notes?: string | null;
          players_processed?: number | null;
          rows_written?: number | null;
          skipped_no_signal?: number | null;
          source_freshness?: Json | null;
          started_at?: string;
          status?: string;
          weights_snapshot?: Json | null;
        };
        Relationships: [];
      };
      brief_editions: {
        Row: {
          article_id: string;
          cadence: string;
          created_at: string;
          discord_posted_at: string | null;
          draft_model: string | null;
          draft_payload: NonNullable<Json>;
          draft_run_id: string | null;
          draft_source: string;
          id: string;
          period_end: string;
          period_start: string;
          pre_backfill_payload: Json | null;
          relay_count: number;
          relay_ids: string[];
          research_log: NonNullable<Json>;
          review_notes: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          season: string;
          title_choice: number | null;
          validation_report: NonNullable<Json>;
          week: number | null;
        };
        ComputedFields: never;
        Insert: {
          article_id: string;
          cadence: string;
          created_at?: string;
          discord_posted_at?: string | null;
          draft_model?: string | null;
          draft_payload: NonNullable<Json>;
          draft_run_id?: string | null;
          draft_source: string;
          id?: string;
          period_end: string;
          period_start: string;
          pre_backfill_payload?: Json | null;
          relay_count?: number;
          relay_ids?: string[];
          research_log?: NonNullable<Json>;
          review_notes?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          season: string;
          title_choice?: number | null;
          validation_report?: NonNullable<Json>;
          week?: number | null;
        };
        Update: {
          article_id?: string;
          cadence?: string;
          created_at?: string;
          discord_posted_at?: string | null;
          draft_model?: string | null;
          draft_payload?: NonNullable<Json>;
          draft_run_id?: string | null;
          draft_source?: string;
          id?: string;
          period_end?: string;
          period_start?: string;
          pre_backfill_payload?: Json | null;
          relay_count?: number;
          relay_ids?: string[];
          research_log?: NonNullable<Json>;
          review_notes?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          season?: string;
          title_choice?: number | null;
          validation_report?: NonNullable<Json>;
          week?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "brief_editions_article_id_fkey";
            columns: ["article_id"];
            isOneToOne: true;
            referencedRelation: "articles";
            referencedColumns: ["id"];
          },
        ];
      };
      client_error_reports: {
        Row: {
          created_at: string;
          deployment_id: string | null;
          details: NonNullable<Json>;
          emailed_at: string | null;
          id: string;
          ip_hash: string | null;
          kind: string;
          message: string;
          noise: string | null;
          path: string;
          user_agent: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deployment_id?: string | null;
          details?: NonNullable<Json>;
          emailed_at?: string | null;
          id?: string;
          ip_hash?: string | null;
          kind: string;
          message: string;
          noise?: string | null;
          path: string;
          user_agent?: string | null;
        };
        Update: {
          created_at?: string;
          deployment_id?: string | null;
          details?: NonNullable<Json>;
          emailed_at?: string | null;
          id?: string;
          ip_hash?: string | null;
          kind?: string;
          message?: string;
          noise?: string | null;
          path?: string;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      commerce_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      community_leagues: {
        Row: {
          added_by: string | null;
          created_at: string;
          id: string;
          is_active: boolean;
          label: string | null;
          last_synced_at: string | null;
          league_id: string;
          sleeper_league_id: string;
          sync_detail: string | null;
          sync_status: string;
          updated_at: string;
          watermark_at: string;
        };
        ComputedFields: never;
        Insert: {
          added_by?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          label?: string | null;
          last_synced_at?: string | null;
          league_id: string;
          sleeper_league_id: string;
          sync_detail?: string | null;
          sync_status?: string;
          updated_at?: string;
          watermark_at?: string;
        };
        Update: {
          added_by?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          label?: string | null;
          last_synced_at?: string | null;
          league_id?: string;
          sleeper_league_id?: string;
          sync_detail?: string | null;
          sync_status?: string;
          updated_at?: string;
          watermark_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "community_leagues_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: true;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      community_ranking_formats: {
        Row: {
          built_at: string;
          eligible_accounts: number;
          eligible_boards: number;
          format_config_id: string;
          groups: string[];
          players_listed: number;
          previous_built_at: string | null;
          published: boolean;
        };
        ComputedFields: never;
        Insert: {
          built_at?: string;
          eligible_accounts?: number;
          eligible_boards?: number;
          format_config_id: string;
          groups?: string[];
          players_listed?: number;
          previous_built_at?: string | null;
          published?: boolean;
        };
        Update: {
          built_at?: string;
          eligible_accounts?: number;
          eligible_boards?: number;
          format_config_id?: string;
          groups?: string[];
          players_listed?: number;
          previous_built_at?: string | null;
          published?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "community_ranking_formats_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: true;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      community_rankings: {
        Row: {
          boards_count: number;
          built_at: string;
          format_config_id: string;
          group_key: string;
          overall_rank: number;
          player_id: string;
          position: string;
          position_rank: number;
          previous_rank: number | null;
          strength: number;
        };
        ComputedFields: never;
        Insert: {
          boards_count: number;
          built_at?: string;
          format_config_id: string;
          group_key?: string;
          overall_rank: number;
          player_id: string;
          position: string;
          position_rank: number;
          previous_rank?: number | null;
          strength: number;
        };
        Update: {
          boards_count?: number;
          built_at?: string;
          format_config_id?: string;
          group_key?: string;
          overall_rank?: number;
          player_id?: string;
          position?: string;
          position_rank?: number;
          previous_rank?: number | null;
          strength?: number;
        };
        Relationships: [
          {
            foreignKeyName: "community_rankings_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_rankings_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      coupons: {
        Row: {
          amount_off_cents: number | null;
          applies_to: string;
          code: string;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          kind: string;
          locked_user_id: string | null;
          max_redemptions: number | null;
          max_redemptions_per_user: number;
          note: string | null;
          percent_off: number | null;
          product_family: string | null;
          product_id: string | null;
          source_order_id: string | null;
          starts_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_off_cents?: number | null;
          applies_to?: string;
          code: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          kind: string;
          locked_user_id?: string | null;
          max_redemptions?: number | null;
          max_redemptions_per_user?: number;
          note?: string | null;
          percent_off?: number | null;
          product_family?: string | null;
          product_id?: string | null;
          source_order_id?: string | null;
          starts_at?: string | null;
          updated_at?: string;
        };
        Update: {
          amount_off_cents?: number | null;
          applies_to?: string;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          kind?: string;
          locked_user_id?: string | null;
          max_redemptions?: number | null;
          max_redemptions_per_user?: number;
          note?: string | null;
          percent_off?: number | null;
          product_family?: string | null;
          product_id?: string | null;
          source_order_id?: string | null;
          starts_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coupons_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coupons_source_order_id_fkey";
            columns: ["source_order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      cron_runs: {
        Row: {
          created_at: string;
          duration_ms: number | null;
          error: string | null;
          finished_at: string | null;
          id: string;
          job_name: string;
          result: Json | null;
          started_at: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          duration_ms?: number | null;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          job_name: string;
          result?: Json | null;
          started_at?: string;
          status: string;
        };
        Update: {
          created_at?: string;
          duration_ms?: number | null;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          job_name?: string;
          result?: Json | null;
          started_at?: string;
          status?: string;
        };
        Relationships: [];
      };
      discord_webhooks: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          label: string;
          updated_at: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          label: string;
          updated_at?: string;
          url: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          label?: string;
          updated_at?: string;
          url?: string;
        };
        Relationships: [];
      };
      donation_receipts: {
        Row: {
          amount_total_cents: number;
          attempts: number;
          claimed_at: string | null;
          created_at: string;
          currency: string;
          dispute_closed_at: string | null;
          dispute_id: string | null;
          dispute_status: string | null;
          disputed_at: string | null;
          id: string;
          last_error: string | null;
          livemode: boolean | null;
          metadata: Json | null;
          owner_alerted_at: string | null;
          receipt_sent_at: string | null;
          refunded_at: string | null;
          refunded_cents: number;
          status: string;
          stripe_payment_intent_id: string | null;
          stripe_session_id: string;
          surface: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_total_cents: number;
          attempts?: number;
          claimed_at?: string | null;
          created_at?: string;
          currency?: string;
          dispute_closed_at?: string | null;
          dispute_id?: string | null;
          dispute_status?: string | null;
          disputed_at?: string | null;
          id?: string;
          last_error?: string | null;
          livemode?: boolean | null;
          metadata?: Json | null;
          owner_alerted_at?: string | null;
          receipt_sent_at?: string | null;
          refunded_at?: string | null;
          refunded_cents?: number;
          status?: string;
          stripe_payment_intent_id?: string | null;
          stripe_session_id: string;
          surface?: string | null;
          updated_at?: string;
        };
        Update: {
          amount_total_cents?: number;
          attempts?: number;
          claimed_at?: string | null;
          created_at?: string;
          currency?: string;
          dispute_closed_at?: string | null;
          dispute_id?: string | null;
          dispute_status?: string | null;
          disputed_at?: string | null;
          id?: string;
          last_error?: string | null;
          livemode?: boolean | null;
          metadata?: Json | null;
          owner_alerted_at?: string | null;
          receipt_sent_at?: string | null;
          refunded_at?: string | null;
          refunded_cents?: number;
          status?: string;
          stripe_payment_intent_id?: string | null;
          stripe_session_id?: string;
          surface?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      draft_market_adp: {
        Row: {
          adp: number;
          adp_median: number;
          computed_at: string;
          draft_rate: number;
          drafts_sampled: number;
          earliest_pick: number;
          format_slug: string;
          latest_pick: number;
          pick_stdev: number | null;
          picks_sampled: number;
          player_id: string;
          player_pool: string;
          season: number;
        };
        ComputedFields: never;
        Insert: {
          adp: number;
          adp_median: number;
          computed_at?: string;
          draft_rate: number;
          drafts_sampled: number;
          earliest_pick: number;
          format_slug: string;
          latest_pick: number;
          pick_stdev?: number | null;
          picks_sampled: number;
          player_id: string;
          player_pool: string;
          season: number;
        };
        Update: {
          adp?: number;
          adp_median?: number;
          computed_at?: string;
          draft_rate?: number;
          drafts_sampled?: number;
          earliest_pick?: number;
          format_slug?: string;
          latest_pick?: number;
          pick_stdev?: number | null;
          picks_sampled?: number;
          player_id?: string;
          player_pool?: string;
          season?: number;
        };
        Relationships: [
          {
            foreignKeyName: "draft_market_adp_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      draft_pick_observations: {
        Row: {
          created_at: string;
          draft_slot: number | null;
          first_seen_at: string;
          id: string;
          metadata: NonNullable<Json>;
          observation_gap_ms: number | null;
          pick_no: number;
          picked_by: string | null;
          roster_id: number | null;
          round: number | null;
          season: number | null;
          sleeper_draft_id: string;
          sleeper_player_id: string | null;
          was_autopick: boolean | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          draft_slot?: number | null;
          first_seen_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          observation_gap_ms?: number | null;
          pick_no: number;
          picked_by?: string | null;
          roster_id?: number | null;
          round?: number | null;
          season?: number | null;
          sleeper_draft_id: string;
          sleeper_player_id?: string | null;
          was_autopick?: boolean | null;
        };
        Update: {
          created_at?: string;
          draft_slot?: number | null;
          first_seen_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          observation_gap_ms?: number | null;
          pick_no?: number;
          picked_by?: string | null;
          roster_id?: number | null;
          round?: number | null;
          season?: number | null;
          sleeper_draft_id?: string;
          sleeper_player_id?: string | null;
          was_autopick?: boolean | null;
        };
        Relationships: [];
      };
      draft_pick_values: {
        Row: {
          captured_at: string;
          created_at: string;
          format_config_id: string;
          id: string;
          metadata: NonNullable<Json>;
          pick_position: string;
          round: number;
          season: number;
          source: string;
          value: number;
        };
        ComputedFields: never;
        Insert: {
          captured_at?: string;
          created_at?: string;
          format_config_id: string;
          id?: string;
          metadata?: NonNullable<Json>;
          pick_position: string;
          round: number;
          season: number;
          source: string;
          value: number;
        };
        Update: {
          captured_at?: string;
          created_at?: string;
          format_config_id?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          pick_position?: string;
          round?: number;
          season?: number;
          source?: string;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "draft_pick_values_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "draft_pick_values_source_fkey";
            columns: ["source"];
            isOneToOne: false;
            referencedRelation: "source_registry";
            referencedColumns: ["slug"];
          },
        ];
      };
      draft_selections: {
        Row: {
          created_at: string;
          draft_slot: number | null;
          draft_status: string | null;
          draft_type: string | null;
          drafted_at: string | null;
          format_slug: string | null;
          id: string;
          ingest_source: string;
          is_keeper: boolean;
          metadata: NonNullable<Json>;
          pick_no: number;
          picked_by: string | null;
          player_id: string | null;
          player_pool: string | null;
          roster_id: number | null;
          round: number | null;
          rounds: number | null;
          season: number;
          sleeper_draft_id: string;
          sleeper_league_id: string | null;
          sleeper_player_id: string | null;
          teams: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          draft_slot?: number | null;
          draft_status?: string | null;
          draft_type?: string | null;
          drafted_at?: string | null;
          format_slug?: string | null;
          id?: string;
          ingest_source: string;
          is_keeper?: boolean;
          metadata?: NonNullable<Json>;
          pick_no: number;
          picked_by?: string | null;
          player_id?: string | null;
          player_pool?: string | null;
          roster_id?: number | null;
          round?: number | null;
          rounds?: number | null;
          season: number;
          sleeper_draft_id: string;
          sleeper_league_id?: string | null;
          sleeper_player_id?: string | null;
          teams?: number | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          draft_slot?: number | null;
          draft_status?: string | null;
          draft_type?: string | null;
          drafted_at?: string | null;
          format_slug?: string | null;
          id?: string;
          ingest_source?: string;
          is_keeper?: boolean;
          metadata?: NonNullable<Json>;
          pick_no?: number;
          picked_by?: string | null;
          player_id?: string | null;
          player_pool?: string | null;
          roster_id?: number | null;
          round?: number | null;
          rounds?: number | null;
          season?: number;
          sleeper_draft_id?: string;
          sleeper_league_id?: string | null;
          sleeper_player_id?: string | null;
          teams?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draft_selections_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      draft_value_settings: {
        Row: {
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          id: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      draft_value_targets: {
        Row: {
          availability: number | null;
          beacon_pick: number | null;
          beacon_rank: number | null;
          beacon_value: number | null;
          beat_rate: number | null;
          category: string;
          computed_at: string;
          confidence: number | null;
          format_slug: string;
          market_adp: number | null;
          market_adp_key: string | null;
          market_source: string | null;
          model_version: string;
          player_id: string;
          points_above_replacement: number | null;
          position: string | null;
          position_adjusted_gap: number | null;
          position_rank: number | null;
          projected_points: number | null;
          projection_source: string | null;
          room_adp: number | null;
          room_drafts_sampled: number | null;
          season: number;
          steal_score: number | null;
          value_gap: number | null;
          verdict: string;
        };
        ComputedFields: never;
        Insert: {
          availability?: number | null;
          beacon_pick?: number | null;
          beacon_rank?: number | null;
          beacon_value?: number | null;
          beat_rate?: number | null;
          category: string;
          computed_at?: string;
          confidence?: number | null;
          format_slug: string;
          market_adp?: number | null;
          market_adp_key?: string | null;
          market_source?: string | null;
          model_version: string;
          player_id: string;
          points_above_replacement?: number | null;
          position?: string | null;
          position_adjusted_gap?: number | null;
          position_rank?: number | null;
          projected_points?: number | null;
          projection_source?: string | null;
          room_adp?: number | null;
          room_drafts_sampled?: number | null;
          season: number;
          steal_score?: number | null;
          value_gap?: number | null;
          verdict: string;
        };
        Update: {
          availability?: number | null;
          beacon_pick?: number | null;
          beacon_rank?: number | null;
          beacon_value?: number | null;
          beat_rate?: number | null;
          category?: string;
          computed_at?: string;
          confidence?: number | null;
          format_slug?: string;
          market_adp?: number | null;
          market_adp_key?: string | null;
          market_source?: string | null;
          model_version?: string;
          player_id?: string;
          points_above_replacement?: number | null;
          position?: string | null;
          position_adjusted_gap?: number | null;
          position_rank?: number | null;
          projected_points?: number | null;
          projection_source?: string | null;
          room_adp?: number | null;
          room_drafts_sampled?: number | null;
          season?: number;
          steal_score?: number | null;
          value_gap?: number | null;
          verdict?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draft_value_targets_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      faab_calculator_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      faab_market_priors: {
        Row: {
          bidders: string;
          built_at: string;
          cell_key: string;
          id: string;
          league_kind: string;
          leagues_count: number;
          p05: number;
          p10: number;
          p25: number;
          p50: number;
          p75: number;
          p90: number;
          p95: number;
          p99: number;
          phase: string;
          position: string;
          runner_up_ratio_p50: number | null;
          sample_size: number;
          season: number;
          seasons: number[];
          superflex: string;
          zero_share: number;
        };
        ComputedFields: never;
        Insert: {
          bidders: string;
          built_at?: string;
          cell_key: string;
          id?: string;
          league_kind: string;
          leagues_count: number;
          p05: number;
          p10: number;
          p25: number;
          p50: number;
          p75: number;
          p90: number;
          p95: number;
          p99: number;
          phase: string;
          position: string;
          runner_up_ratio_p50?: number | null;
          sample_size: number;
          season: number;
          seasons: number[];
          superflex: string;
          zero_share: number;
        };
        Update: {
          bidders?: string;
          built_at?: string;
          cell_key?: string;
          id?: string;
          league_kind?: string;
          leagues_count?: number;
          p05?: number;
          p10?: number;
          p25?: number;
          p50?: number;
          p75?: number;
          p90?: number;
          p95?: number;
          p99?: number;
          phase?: string;
          position?: string;
          runner_up_ratio_p50?: number | null;
          sample_size?: number;
          season?: number;
          seasons?: number[];
          superflex?: string;
          zero_share?: number;
        };
        Relationships: [];
      };
      faab_prior_auctions: {
        Row: {
          alive_fraction: number | null;
          bidder_count: number;
          built_at: string;
          id: number;
          league_id: string;
          league_kind: string;
          player_sleeper_id: string;
          position: string | null;
          runner_up_pct: number | null;
          season: number;
          superflex: boolean;
          week: number;
          winning_pct: number;
        };
        ComputedFields: never;
        Insert: {
          alive_fraction?: number | null;
          bidder_count: number;
          built_at?: string;
          id?: never;
          league_id: string;
          league_kind: string;
          player_sleeper_id: string;
          position?: string | null;
          runner_up_pct?: number | null;
          season: number;
          superflex: boolean;
          week: number;
          winning_pct: number;
        };
        Update: {
          alive_fraction?: number | null;
          bidder_count?: number;
          built_at?: string;
          id?: never;
          league_id?: string;
          league_kind?: string;
          player_sleeper_id?: string;
          position?: string | null;
          runner_up_pct?: number | null;
          season?: number;
          superflex?: boolean;
          week?: number;
          winning_pct?: number;
        };
        Relationships: [
          {
            foreignKeyName: "faab_prior_auctions_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      faab_prior_build_state: {
        Row: {
          current_season: number | null;
          id: string;
          last_cells_built_at: string | null;
          last_pass_completed_at: string | null;
          lease_token: string | null;
          lease_until: string | null;
          logic_version: number;
          pass_cursor: string | null;
          pass_dirty_seasons: number[];
          pass_full: boolean;
          pass_logic_version: number | null;
          pass_season: number | null;
          pass_since: string | null;
          pass_started_at: string | null;
          updated_at: string;
          watermark: string | null;
        };
        ComputedFields: never;
        Insert: {
          current_season?: number | null;
          id?: string;
          last_cells_built_at?: string | null;
          last_pass_completed_at?: string | null;
          lease_token?: string | null;
          lease_until?: string | null;
          logic_version?: number;
          pass_cursor?: string | null;
          pass_dirty_seasons?: number[];
          pass_full?: boolean;
          pass_logic_version?: number | null;
          pass_season?: number | null;
          pass_since?: string | null;
          pass_started_at?: string | null;
          updated_at?: string;
          watermark?: string | null;
        };
        Update: {
          current_season?: number | null;
          id?: string;
          last_cells_built_at?: string | null;
          last_pass_completed_at?: string | null;
          lease_token?: string | null;
          lease_until?: string | null;
          logic_version?: number;
          pass_cursor?: string | null;
          pass_dirty_seasons?: number[];
          pass_full?: boolean;
          pass_logic_version?: number | null;
          pass_season?: number | null;
          pass_since?: string | null;
          pass_started_at?: string | null;
          updated_at?: string;
          watermark?: string | null;
        };
        Relationships: [];
      };
      finished_projection_seasons: {
        Row: {
          grading_rules: string;
          row_count: number;
          saved_at: string;
          season: number;
        };
        ComputedFields: never;
        Insert: {
          grading_rules: string;
          row_count: number;
          saved_at: string;
          season: number;
        };
        Update: {
          grading_rules?: string;
          row_count?: number;
          saved_at?: string;
          season?: number;
        };
        Relationships: [];
      };
      finished_projection_weeks: {
        Row: {
          player_id: string;
          saved_at: string;
          season: number;
          source: string;
          weeks: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          player_id: string;
          saved_at: string;
          season: number;
          source: string;
          weeks: NonNullable<Json>;
        };
        Update: {
          player_id?: string;
          saved_at?: string;
          season?: number;
          source?: string;
          weeks?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "finished_projection_weeks_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      format_configs: {
        Row: {
          created_at: string;
          display_name: string;
          display_order: number | null;
          id: string;
          is_active: boolean;
          is_bestball: boolean;
          is_default: boolean;
          is_superflex: boolean;
          league_type: string;
          scoring_type: string;
          slug: string;
          te_premium_bonus: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name: string;
          display_order?: number | null;
          id?: string;
          is_active?: boolean;
          is_bestball?: boolean;
          is_default?: boolean;
          is_superflex?: boolean;
          league_type: string;
          scoring_type: string;
          slug: string;
          te_premium_bonus?: number;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          display_order?: number | null;
          id?: string;
          is_active?: boolean;
          is_bestball?: boolean;
          is_default?: boolean;
          is_superflex?: boolean;
          league_type?: string;
          scoring_type?: string;
          slug?: string;
          te_premium_bonus?: number;
        };
        Relationships: [];
      };
      game_plan_choices: {
        Row: {
          created_at: string;
          direction: string | null;
          id: string;
          league_id: string;
          never_target_player_ids: string[];
          never_trade_pick_keys: string[];
          never_trade_player_ids: string[];
          never_trade_with_roster_ids: number[];
          roster_id: number;
          updated_at: string;
          user_id: string;
          want_positions: string[];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          direction?: string | null;
          id?: string;
          league_id: string;
          never_target_player_ids?: string[];
          never_trade_pick_keys?: string[];
          never_trade_player_ids?: string[];
          never_trade_with_roster_ids?: number[];
          roster_id: number;
          updated_at?: string;
          user_id: string;
          want_positions?: string[];
        };
        Update: {
          created_at?: string;
          direction?: string | null;
          id?: string;
          league_id?: string;
          never_target_player_ids?: string[];
          never_trade_pick_keys?: string[];
          never_trade_player_ids?: string[];
          never_trade_with_roster_ids?: number[];
          roster_id?: number;
          updated_at?: string;
          user_id?: string;
          want_positions?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "game_plan_choices_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      game_plan_personal_results: {
        Row: {
          advice: NonNullable<Json>;
          fingerprint: string;
          generated_at: string;
          league_id: string;
          roster_id: number;
          source: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          advice: NonNullable<Json>;
          fingerprint: string;
          generated_at?: string;
          league_id: string;
          roster_id: number;
          source: string;
          user_id: string;
        };
        Update: {
          advice?: NonNullable<Json>;
          fingerprint?: string;
          generated_at?: string;
          league_id?: string;
          roster_id?: number;
          source?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "game_plan_personal_results_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      guide_entries: {
        Row: {
          body: string;
          created_at: string;
          display_order: number;
          heading: string;
          id: string;
          is_global: boolean;
          is_published: boolean;
          kind: string;
          page_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          display_order?: number;
          heading: string;
          id?: string;
          is_global?: boolean;
          is_published?: boolean;
          kind: string;
          page_id: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          display_order?: number;
          heading?: string;
          id?: string;
          is_global?: boolean;
          is_published?: boolean;
          kind?: string;
          page_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guide_entries_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "guide_pages";
            referencedColumns: ["id"];
          },
        ];
      };
      guide_pages: {
        Row: {
          created_at: string;
          description: string | null;
          display_order: number;
          id: string;
          page_key: string;
          route_example: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          display_order?: number;
          id?: string;
          page_key: string;
          route_example?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          display_order?: number;
          id?: string;
          page_key?: string;
          route_example?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      guide_question_submissions: {
        Row: {
          answer_email_claimed_at: string | null;
          created_at: string;
          email: string | null;
          id: string;
          ip_hash: string | null;
          kind: string | null;
          name: string;
          page_key: string;
          question: string;
          resolved_at: string | null;
          resolved_entry_id: string | null;
          status: string;
          submitted_user_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          answer_email_claimed_at?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          ip_hash?: string | null;
          kind?: string | null;
          name: string;
          page_key: string;
          question: string;
          resolved_at?: string | null;
          resolved_entry_id?: string | null;
          status?: string;
          submitted_user_id?: string | null;
          updated_at?: string;
        };
        Update: {
          answer_email_claimed_at?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          ip_hash?: string | null;
          kind?: string | null;
          name?: string;
          page_key?: string;
          question?: string;
          resolved_at?: string | null;
          resolved_entry_id?: string | null;
          status?: string;
          submitted_user_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guide_question_submissions_resolved_entry_id_fkey";
            columns: ["resolved_entry_id"];
            isOneToOne: false;
            referencedRelation: "guide_entries";
            referencedColumns: ["id"];
          },
        ];
      };
      history_player_season_stats: {
        Row: {
          games: number;
          history_player_id: string;
          max_pass_td: number;
          max_pass_yd: number;
          max_rec: number;
          max_rec_td: number;
          max_rec_yd: number;
          max_rush_td: number;
          max_rush_yd: number;
          pass_td: number;
          pass_yd: number;
          position: string | null;
          ppr_finish: number | null;
          ppr_points: number;
          rec: number;
          rec_td: number;
          rec_yd: number;
          rush_td: number;
          rush_yd: number;
          season: number;
          team_code: string | null;
        };
        ComputedFields: never;
        Insert: {
          games?: number;
          history_player_id: string;
          max_pass_td?: number;
          max_pass_yd?: number;
          max_rec?: number;
          max_rec_td?: number;
          max_rec_yd?: number;
          max_rush_td?: number;
          max_rush_yd?: number;
          pass_td?: number;
          pass_yd?: number;
          position?: string | null;
          ppr_finish?: number | null;
          ppr_points?: number;
          rec?: number;
          rec_td?: number;
          rec_yd?: number;
          rush_td?: number;
          rush_yd?: number;
          season: number;
          team_code?: string | null;
        };
        Update: {
          games?: number;
          history_player_id?: string;
          max_pass_td?: number;
          max_pass_yd?: number;
          max_rec?: number;
          max_rec_td?: number;
          max_rec_yd?: number;
          max_rush_td?: number;
          max_rush_yd?: number;
          pass_td?: number;
          pass_yd?: number;
          position?: string | null;
          ppr_finish?: number | null;
          ppr_points?: number;
          rec?: number;
          rec_td?: number;
          rec_yd?: number;
          rush_td?: number;
          rush_yd?: number;
          season?: number;
          team_code?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "history_player_season_stats_history_player_id_fkey";
            columns: ["history_player_id"];
            isOneToOne: false;
            referencedRelation: "history_players";
            referencedColumns: ["id"];
          },
        ];
      };
      history_player_seasons: {
        Row: {
          franchise_key: string | null;
          history_player_id: string;
          id: number;
          metadata: Json | null;
          position: string | null;
          season: number;
          team_code: string;
        };
        ComputedFields: never;
        Insert: {
          franchise_key?: string | null;
          history_player_id: string;
          id?: never;
          metadata?: Json | null;
          position?: string | null;
          season: number;
          team_code: string;
        };
        Update: {
          franchise_key?: string | null;
          history_player_id?: string;
          id?: never;
          metadata?: Json | null;
          position?: string | null;
          season?: number;
          team_code?: string;
        };
        Relationships: [
          {
            foreignKeyName: "history_player_seasons_history_player_id_fkey";
            columns: ["history_player_id"];
            isOneToOne: false;
            referencedRelation: "history_players";
            referencedColumns: ["id"];
          },
        ];
      };
      history_players: {
        Row: {
          all_pro: number;
          birth_date: string | null;
          career_games: number | null;
          career_pass_td: number | null;
          career_pass_yd: number | null;
          career_rec: number | null;
          career_rec_td: number | null;
          career_rec_yd: number | null;
          career_rush_td: number | null;
          career_rush_yd: number | null;
          college: string | null;
          draft_pick: number | null;
          draft_round: number | null;
          draft_team: string | null;
          draft_year: number | null;
          first_name: string | null;
          first_season: number;
          franchise_keys: string[];
          full_name: string;
          gsis_id: string | null;
          headshot_url: string | null;
          hof: boolean;
          id: string;
          last_name: string | null;
          last_season: number;
          metadata: Json | null;
          natural_key: string;
          pfr_id: string | null;
          player_id: string | null;
          position: string | null;
          pro_bowls: number;
          prominence: number;
          search_name: string;
          seasons_played: number;
          sleeper_id: string | null;
          synced_at: string;
        };
        ComputedFields: never;
        Insert: {
          all_pro?: number;
          birth_date?: string | null;
          career_games?: number | null;
          career_pass_td?: number | null;
          career_pass_yd?: number | null;
          career_rec?: number | null;
          career_rec_td?: number | null;
          career_rec_yd?: number | null;
          career_rush_td?: number | null;
          career_rush_yd?: number | null;
          college?: string | null;
          draft_pick?: number | null;
          draft_round?: number | null;
          draft_team?: string | null;
          draft_year?: number | null;
          first_name?: string | null;
          first_season: number;
          franchise_keys?: string[];
          full_name: string;
          gsis_id?: string | null;
          headshot_url?: string | null;
          hof?: boolean;
          id?: string;
          last_name?: string | null;
          last_season: number;
          metadata?: Json | null;
          natural_key: string;
          pfr_id?: string | null;
          player_id?: string | null;
          position?: string | null;
          pro_bowls?: number;
          prominence?: number;
          search_name: string;
          seasons_played?: number;
          sleeper_id?: string | null;
          synced_at?: string;
        };
        Update: {
          all_pro?: number;
          birth_date?: string | null;
          career_games?: number | null;
          career_pass_td?: number | null;
          career_pass_yd?: number | null;
          career_rec?: number | null;
          career_rec_td?: number | null;
          career_rec_yd?: number | null;
          career_rush_td?: number | null;
          career_rush_yd?: number | null;
          college?: string | null;
          draft_pick?: number | null;
          draft_round?: number | null;
          draft_team?: string | null;
          draft_year?: number | null;
          first_name?: string | null;
          first_season?: number;
          franchise_keys?: string[];
          full_name?: string;
          gsis_id?: string | null;
          headshot_url?: string | null;
          hof?: boolean;
          id?: string;
          last_name?: string | null;
          last_season?: number;
          metadata?: Json | null;
          natural_key?: string;
          pfr_id?: string | null;
          player_id?: string | null;
          position?: string | null;
          pro_bowls?: number;
          prominence?: number;
          search_name?: string;
          seasons_played?: number;
          sleeper_id?: string | null;
          synced_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "history_players_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      league_activity: {
        Row: {
          category: string;
          created_at: string;
          dedupe_key: string;
          detected_at: string;
          id: string;
          kind: string;
          league_id: string;
          observed_from: string | null;
          occurred_at: string;
          occurred_at_precision: string;
          payload: NonNullable<Json>;
          player_ids: string[];
          roster_ids: number[];
          season: number | null;
          week: number | null;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          created_at?: string;
          dedupe_key: string;
          detected_at?: string;
          id?: string;
          kind: string;
          league_id: string;
          observed_from?: string | null;
          occurred_at: string;
          occurred_at_precision?: string;
          payload?: NonNullable<Json>;
          player_ids?: string[];
          roster_ids?: number[];
          season?: number | null;
          week?: number | null;
        };
        Update: {
          category?: string;
          created_at?: string;
          dedupe_key?: string;
          detected_at?: string;
          id?: string;
          kind?: string;
          league_id?: string;
          observed_from?: string | null;
          occurred_at?: string;
          occurred_at_precision?: string;
          payload?: NonNullable<Json>;
          player_ids?: string[];
          roster_ids?: number[];
          season?: number | null;
          week?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "league_activity_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_blueprint_cache: {
        Row: {
          fingerprint: string;
          format_config_id: string;
          generated_at: string;
          id: string;
          league_id: string;
          model_version: number;
          roster_id: number;
          season: string;
          source: string;
          view: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          fingerprint: string;
          format_config_id: string;
          generated_at?: string;
          id?: string;
          league_id: string;
          model_version: number;
          roster_id: number;
          season: string;
          source: string;
          view: NonNullable<Json>;
        };
        Update: {
          fingerprint?: string;
          format_config_id?: string;
          generated_at?: string;
          id?: string;
          league_id?: string;
          model_version?: number;
          roster_id?: number;
          season?: string;
          source?: string;
          view?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "league_blueprint_cache_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "league_blueprint_cache_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_blueprint_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      league_bulk_sync_requests: {
        Row: {
          completed_at: string | null;
          id: string;
          league_count: number;
          requested_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          completed_at?: string | null;
          id?: string;
          league_count?: number;
          requested_at?: string;
          user_id: string;
        };
        Update: {
          completed_at?: string | null;
          id?: string;
          league_count?: number;
          requested_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      league_drafts: {
        Row: {
          created_at: string;
          draft_order: Json | null;
          id: string;
          league_id: string;
          metadata: NonNullable<Json>;
          pick_capture_attempts: number;
          picks_captured_at: string | null;
          season: number;
          settings: Json | null;
          sleeper_draft_id: string;
          slot_to_roster_id: NonNullable<Json>;
          start_time: string | null;
          status: string | null;
          type: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          draft_order?: Json | null;
          id?: string;
          league_id: string;
          metadata?: NonNullable<Json>;
          pick_capture_attempts?: number;
          picks_captured_at?: string | null;
          season: number;
          settings?: Json | null;
          sleeper_draft_id: string;
          slot_to_roster_id?: NonNullable<Json>;
          start_time?: string | null;
          status?: string | null;
          type?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          draft_order?: Json | null;
          id?: string;
          league_id?: string;
          metadata?: NonNullable<Json>;
          pick_capture_attempts?: number;
          picks_captured_at?: string | null;
          season?: number;
          settings?: Json | null;
          sleeper_draft_id?: string;
          slot_to_roster_id?: NonNullable<Json>;
          start_time?: string | null;
          status?: string | null;
          type?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "league_drafts_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_manager_ledger_cache: {
        Row: {
          actual_losses: number;
          actual_ties: number;
          actual_wins: number;
          best_lineup_losses: number;
          best_lineup_ties: number;
          best_lineup_wins: number;
          draft_above_baseline: number;
          draft_picks: number;
          draft_points: number;
          draft_rank: number | null;
          efficiency_rank: number | null;
          fingerprint: string;
          generated_at: string;
          gradable_slots: NonNullable<Json>;
          graded_weeks: NonNullable<Json>;
          id: string;
          league_id: string;
          lineup_efficiency: number | null;
          model_version: string;
          moves: NonNullable<Json>;
          optimal_points: number;
          points_left: number;
          scoring_rank: number | null;
          season: number;
          set_points: number;
          sleeper_roster_id: number;
          trade_any_picks: boolean;
          trade_count: number;
          trade_net: number;
          trade_points_in: number;
          trade_points_out: number;
          trade_rank: number | null;
          ungradable_slots: NonNullable<Json>;
          waiver_faab_spent: number | null;
          waiver_hits: number;
          waiver_moves: number;
          waiver_points_on_roster: number;
          waiver_points_per_dollar: number | null;
          waiver_points_started: number;
          waiver_rank: number | null;
          weeks: NonNullable<Json>;
          weeks_graded: number;
          weeks_with_ungraded_slots: number;
          wins_left_on_bench: number;
        };
        ComputedFields: never;
        Insert: {
          actual_losses?: number;
          actual_ties?: number;
          actual_wins?: number;
          best_lineup_losses?: number;
          best_lineup_ties?: number;
          best_lineup_wins?: number;
          draft_above_baseline?: number;
          draft_picks?: number;
          draft_points?: number;
          draft_rank?: number | null;
          efficiency_rank?: number | null;
          fingerprint: string;
          generated_at?: string;
          gradable_slots?: NonNullable<Json>;
          graded_weeks?: NonNullable<Json>;
          id?: string;
          league_id: string;
          lineup_efficiency?: number | null;
          model_version?: string;
          moves?: NonNullable<Json>;
          optimal_points?: number;
          points_left?: number;
          scoring_rank?: number | null;
          season: number;
          set_points?: number;
          sleeper_roster_id: number;
          trade_any_picks?: boolean;
          trade_count?: number;
          trade_net?: number;
          trade_points_in?: number;
          trade_points_out?: number;
          trade_rank?: number | null;
          ungradable_slots?: NonNullable<Json>;
          waiver_faab_spent?: number | null;
          waiver_hits?: number;
          waiver_moves?: number;
          waiver_points_on_roster?: number;
          waiver_points_per_dollar?: number | null;
          waiver_points_started?: number;
          waiver_rank?: number | null;
          weeks?: NonNullable<Json>;
          weeks_graded?: number;
          weeks_with_ungraded_slots?: number;
          wins_left_on_bench?: number;
        };
        Update: {
          actual_losses?: number;
          actual_ties?: number;
          actual_wins?: number;
          best_lineup_losses?: number;
          best_lineup_ties?: number;
          best_lineup_wins?: number;
          draft_above_baseline?: number;
          draft_picks?: number;
          draft_points?: number;
          draft_rank?: number | null;
          efficiency_rank?: number | null;
          fingerprint?: string;
          generated_at?: string;
          gradable_slots?: NonNullable<Json>;
          graded_weeks?: NonNullable<Json>;
          id?: string;
          league_id?: string;
          lineup_efficiency?: number | null;
          model_version?: string;
          moves?: NonNullable<Json>;
          optimal_points?: number;
          points_left?: number;
          scoring_rank?: number | null;
          season?: number;
          set_points?: number;
          sleeper_roster_id?: number;
          trade_any_picks?: boolean;
          trade_count?: number;
          trade_net?: number;
          trade_points_in?: number;
          trade_points_out?: number;
          trade_rank?: number | null;
          ungradable_slots?: NonNullable<Json>;
          waiver_faab_spent?: number | null;
          waiver_hits?: number;
          waiver_moves?: number;
          waiver_points_on_roster?: number;
          waiver_points_per_dollar?: number | null;
          waiver_points_started?: number;
          waiver_rank?: number | null;
          weeks?: NonNullable<Json>;
          weeks_graded?: number;
          weeks_with_ungraded_slots?: number;
          wins_left_on_bench?: number;
        };
        Relationships: [
          {
            foreignKeyName: "league_manager_ledger_cache_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_matchups: {
        Row: {
          id: string;
          is_final: boolean;
          league_id: string;
          matchup_id: number | null;
          metadata: Json | null;
          player_ids: NonNullable<Json>;
          player_points: NonNullable<Json>;
          points: number;
          season: number;
          sleeper_roster_id: number;
          starter_ids: NonNullable<Json>;
          starter_points: NonNullable<Json>;
          synced_at: string;
          week: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          is_final?: boolean;
          league_id: string;
          matchup_id?: number | null;
          metadata?: Json | null;
          player_ids?: NonNullable<Json>;
          player_points?: NonNullable<Json>;
          points?: number;
          season: number;
          sleeper_roster_id: number;
          starter_ids?: NonNullable<Json>;
          starter_points?: NonNullable<Json>;
          synced_at?: string;
          week: number;
        };
        Update: {
          id?: string;
          is_final?: boolean;
          league_id?: string;
          matchup_id?: number | null;
          metadata?: Json | null;
          player_ids?: NonNullable<Json>;
          player_points?: NonNullable<Json>;
          points?: number;
          season?: number;
          sleeper_roster_id?: number;
          starter_ids?: NonNullable<Json>;
          starter_points?: NonNullable<Json>;
          synced_at?: string;
          week?: number;
        };
        Relationships: [
          {
            foreignKeyName: "league_matchups_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_positional_war_cache: {
        Row: {
          avg_seated_points: number | null;
          cliff_rank: number | null;
          curve: NonNullable<Json>;
          deficit: number | null;
          fingerprint: string;
          from_week: number;
          generated_at: string;
          id: string;
          league_id: string;
          model_version: string;
          position: string;
          replacement_points: number | null;
          season: number;
          shallow_pool: boolean;
          structural_demand: number;
          through_week: number;
          war_at_demand: number | null;
          war_rank_1: number | null;
          weekly_diagnostics: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          avg_seated_points?: number | null;
          cliff_rank?: number | null;
          curve?: NonNullable<Json>;
          deficit?: number | null;
          fingerprint: string;
          from_week: number;
          generated_at?: string;
          id?: string;
          league_id: string;
          model_version?: string;
          position: string;
          replacement_points?: number | null;
          season: number;
          shallow_pool?: boolean;
          structural_demand: number;
          through_week: number;
          war_at_demand?: number | null;
          war_rank_1?: number | null;
          weekly_diagnostics?: NonNullable<Json>;
        };
        Update: {
          avg_seated_points?: number | null;
          cliff_rank?: number | null;
          curve?: NonNullable<Json>;
          deficit?: number | null;
          fingerprint?: string;
          from_week?: number;
          generated_at?: string;
          id?: string;
          league_id?: string;
          model_version?: string;
          position?: string;
          replacement_points?: number | null;
          season?: number;
          shallow_pool?: boolean;
          structural_demand?: number;
          through_week?: number;
          war_at_demand?: number | null;
          war_rank_1?: number | null;
          weekly_diagnostics?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "league_positional_war_cache_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_power_pulse_cache: {
        Row: {
          bye_odds: number | null;
          chop_odds_this_week: number | null;
          chopped: boolean;
          components: NonNullable<Json>;
          drivers: NonNullable<Json>;
          expected_points_per_week: number | null;
          expected_points_stdev: number | null;
          expected_weeks_alive: number | null;
          expected_wins: number | null;
          generated_at: string;
          id: string;
          last_place_odds: number | null;
          league_id: string;
          lineup_efficiency: number | null;
          lineup_efficiency_rank: number | null;
          lineup_points_lost: number | null;
          model_version: string;
          playoff_odds: number | null;
          power_pulse: number;
          projected_losses: number | null;
          projected_ties: number | null;
          projected_wins: number | null;
          pulse_rank: number | null;
          reliability_rank: number | null;
          reliability_score: number | null;
          roster_id: string;
          score_depth: number | null;
          score_depth_rank: number | null;
          score_form: number | null;
          score_form_rank: number | null;
          score_points: number | null;
          score_points_rank: number | null;
          score_schedule: number | null;
          score_schedule_rank: number | null;
          season: number;
          sos_points: number | null;
          sos_rank: number | null;
          survive_all_odds: number | null;
          through_week: number;
          title_odds: number | null;
          weekly: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          bye_odds?: number | null;
          chop_odds_this_week?: number | null;
          chopped?: boolean;
          components?: NonNullable<Json>;
          drivers?: NonNullable<Json>;
          expected_points_per_week?: number | null;
          expected_points_stdev?: number | null;
          expected_weeks_alive?: number | null;
          expected_wins?: number | null;
          generated_at?: string;
          id?: string;
          last_place_odds?: number | null;
          league_id: string;
          lineup_efficiency?: number | null;
          lineup_efficiency_rank?: number | null;
          lineup_points_lost?: number | null;
          model_version?: string;
          playoff_odds?: number | null;
          power_pulse: number;
          projected_losses?: number | null;
          projected_ties?: number | null;
          projected_wins?: number | null;
          pulse_rank?: number | null;
          reliability_rank?: number | null;
          reliability_score?: number | null;
          roster_id: string;
          score_depth?: number | null;
          score_depth_rank?: number | null;
          score_form?: number | null;
          score_form_rank?: number | null;
          score_points?: number | null;
          score_points_rank?: number | null;
          score_schedule?: number | null;
          score_schedule_rank?: number | null;
          season: number;
          sos_points?: number | null;
          sos_rank?: number | null;
          survive_all_odds?: number | null;
          through_week?: number;
          title_odds?: number | null;
          weekly?: NonNullable<Json>;
        };
        Update: {
          bye_odds?: number | null;
          chop_odds_this_week?: number | null;
          chopped?: boolean;
          components?: NonNullable<Json>;
          drivers?: NonNullable<Json>;
          expected_points_per_week?: number | null;
          expected_points_stdev?: number | null;
          expected_weeks_alive?: number | null;
          expected_wins?: number | null;
          generated_at?: string;
          id?: string;
          last_place_odds?: number | null;
          league_id?: string;
          lineup_efficiency?: number | null;
          lineup_efficiency_rank?: number | null;
          lineup_points_lost?: number | null;
          model_version?: string;
          playoff_odds?: number | null;
          power_pulse?: number;
          projected_losses?: number | null;
          projected_ties?: number | null;
          projected_wins?: number | null;
          pulse_rank?: number | null;
          reliability_rank?: number | null;
          reliability_score?: number | null;
          roster_id?: string;
          score_depth?: number | null;
          score_depth_rank?: number | null;
          score_form?: number | null;
          score_form_rank?: number | null;
          score_points?: number | null;
          score_points_rank?: number | null;
          score_schedule?: number | null;
          score_schedule_rank?: number | null;
          season?: number;
          sos_points?: number | null;
          sos_rank?: number | null;
          survive_all_odds?: number | null;
          through_week?: number;
          title_odds?: number | null;
          weekly?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "league_power_pulse_cache_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "league_power_pulse_cache_roster_id_fkey";
            columns: ["roster_id"];
            isOneToOne: false;
            referencedRelation: "rosters";
            referencedColumns: ["id"];
          },
        ];
      };
      league_power_pulse_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      league_power_rankings_cache: {
        Row: {
          bench_value: number;
          format_config_id: string;
          generated_at: string;
          id: string;
          league_id: string;
          overall_rank: number | null;
          picks_value: number;
          positional_breakdowns: NonNullable<Json>;
          roster_id: string;
          source: string;
          starter_rank: number | null;
          starter_value: number;
          total_value: number;
        };
        ComputedFields: never;
        Insert: {
          bench_value?: number;
          format_config_id: string;
          generated_at?: string;
          id?: string;
          league_id: string;
          overall_rank?: number | null;
          picks_value?: number;
          positional_breakdowns?: NonNullable<Json>;
          roster_id: string;
          source: string;
          starter_rank?: number | null;
          starter_value?: number;
          total_value?: number;
        };
        Update: {
          bench_value?: number;
          format_config_id?: string;
          generated_at?: string;
          id?: string;
          league_id?: string;
          overall_rank?: number | null;
          picks_value?: number;
          positional_breakdowns?: NonNullable<Json>;
          roster_id?: string;
          source?: string;
          starter_rank?: number | null;
          starter_value?: number;
          total_value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "league_power_rankings_cache_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "league_power_rankings_cache_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "league_power_rankings_cache_roster_id_fkey";
            columns: ["roster_id"];
            isOneToOne: false;
            referencedRelation: "rosters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "league_power_rankings_cache_source_fkey";
            columns: ["source"];
            isOneToOne: false;
            referencedRelation: "source_registry";
            referencedColumns: ["slug"];
          },
        ];
      };
      league_refresh_attempts: {
        Row: {
          last_attempt_at: string;
          league_id: string;
          triggered_by_user_id: string | null;
          triggered_via: string | null;
        };
        ComputedFields: never;
        Insert: {
          last_attempt_at?: string;
          league_id: string;
          triggered_by_user_id?: string | null;
          triggered_via?: string | null;
        };
        Update: {
          last_attempt_at?: string;
          league_id?: string;
          triggered_by_user_id?: string | null;
          triggered_via?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "league_refresh_attempts_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: true;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_relay_posts: {
        Row: {
          created_at: string;
          dedupe_key: string;
          discord_channel_id: string | null;
          discord_message_id: string | null;
          error: string | null;
          id: string;
          league_id: string;
          message_type: string;
          payload: Json | null;
          posted_at: string | null;
          season: number | null;
          send_started_at: string | null;
          status: string;
          webhook_id: string | null;
          week: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          dedupe_key: string;
          discord_channel_id?: string | null;
          discord_message_id?: string | null;
          error?: string | null;
          id?: string;
          league_id: string;
          message_type: string;
          payload?: Json | null;
          posted_at?: string | null;
          season?: number | null;
          send_started_at?: string | null;
          status?: string;
          webhook_id?: string | null;
          week?: number | null;
        };
        Update: {
          created_at?: string;
          dedupe_key?: string;
          discord_channel_id?: string | null;
          discord_message_id?: string | null;
          error?: string | null;
          id?: string;
          league_id?: string;
          message_type?: string;
          payload?: Json | null;
          posted_at?: string | null;
          season?: number | null;
          send_started_at?: string | null;
          status?: string;
          webhook_id?: string | null;
          week?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "league_relay_posts_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "league_relay_posts_webhook_id_fkey";
            columns: ["webhook_id"];
            isOneToOne: false;
            referencedRelation: "discord_webhooks";
            referencedColumns: ["id"];
          },
        ];
      };
      league_relay_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      league_roster_age_history: {
        Row: {
          ages: NonNullable<Json>;
          as_of_day: string;
          id: string;
          league_id: string;
          roster_id: number;
          season: string;
        };
        ComputedFields: never;
        Insert: {
          ages: NonNullable<Json>;
          as_of_day: string;
          id?: string;
          league_id: string;
          roster_id: number;
          season: string;
        };
        Update: {
          ages?: NonNullable<Json>;
          as_of_day?: string;
          id?: string;
          league_id?: string;
          roster_id?: number;
          season?: string;
        };
        Relationships: [
          {
            foreignKeyName: "league_roster_age_history_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_sync_attempts: {
        Row: {
          actor_key: string;
          claimed_at: string;
          released_at: string | null;
          sleeper_league_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_key: string;
          claimed_at?: string;
          released_at?: string | null;
          sleeper_league_id?: string | null;
        };
        Update: {
          actor_key?: string;
          claimed_at?: string;
          released_at?: string | null;
          sleeper_league_id?: string | null;
        };
        Relationships: [];
      };
      league_sync_jobs: {
        Row: {
          attempts: number;
          created_at: string;
          duration_ms: number | null;
          finished_at: string | null;
          id: string;
          job_kind: string;
          last_error: string | null;
          league_name: string | null;
          manager_run_id: string | null;
          request_id: string | null;
          run_after: string;
          sleeper_calls: number | null;
          sleeper_league_id: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          created_at?: string;
          duration_ms?: number | null;
          finished_at?: string | null;
          id?: string;
          job_kind?: string;
          last_error?: string | null;
          league_name?: string | null;
          manager_run_id?: string | null;
          request_id?: string | null;
          run_after?: string;
          sleeper_calls?: number | null;
          sleeper_league_id: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          duration_ms?: number | null;
          finished_at?: string | null;
          id?: string;
          job_kind?: string;
          last_error?: string | null;
          league_name?: string | null;
          manager_run_id?: string | null;
          request_id?: string | null;
          run_after?: string;
          sleeper_calls?: number | null;
          sleeper_league_id?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "league_sync_jobs_manager_run_id_fkey";
            columns: ["manager_run_id"];
            isOneToOne: false;
            referencedRelation: "manager_pulse_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "league_sync_jobs_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "league_bulk_sync_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      league_sync_worker_lease: {
        Row: {
          held_until: string;
          holder: string | null;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          held_until?: string;
          holder?: string | null;
          id?: string;
          updated_at?: string;
        };
        Update: {
          held_until?: string;
          holder?: string | null;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      league_transactions: {
        Row: {
          adds: NonNullable<Json>;
          created_at: string;
          created_at_sleeper: string | null;
          draft_picks: NonNullable<Json>;
          drops: NonNullable<Json>;
          id: string;
          league_id: string;
          metadata: NonNullable<Json>;
          roster_ids: NonNullable<Json>;
          season: number | null;
          sleeper_transaction_id: string;
          status: string | null;
          type: string;
          updated_at: string;
          waiver_budget: NonNullable<Json>;
          week: number | null;
        };
        ComputedFields: never;
        Insert: {
          adds?: NonNullable<Json>;
          created_at?: string;
          created_at_sleeper?: string | null;
          draft_picks?: NonNullable<Json>;
          drops?: NonNullable<Json>;
          id?: string;
          league_id: string;
          metadata?: NonNullable<Json>;
          roster_ids?: NonNullable<Json>;
          season?: number | null;
          sleeper_transaction_id: string;
          status?: string | null;
          type: string;
          updated_at?: string;
          waiver_budget?: NonNullable<Json>;
          week?: number | null;
        };
        Update: {
          adds?: NonNullable<Json>;
          created_at?: string;
          created_at_sleeper?: string | null;
          draft_picks?: NonNullable<Json>;
          drops?: NonNullable<Json>;
          id?: string;
          league_id?: string;
          metadata?: NonNullable<Json>;
          roster_ids?: NonNullable<Json>;
          season?: number | null;
          sleeper_transaction_id?: string;
          status?: string | null;
          type?: string;
          updated_at?: string;
          waiver_budget?: NonNullable<Json>;
          week?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "league_transactions_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_users: {
        Row: {
          avatar: string | null;
          created_at: string;
          display_name: string | null;
          id: string;
          is_commissioner: boolean;
          is_owner: boolean;
          league_id: string;
          metadata: NonNullable<Json>;
          sleeper_user_id: string;
          team_name: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          avatar?: string | null;
          created_at?: string;
          display_name?: string | null;
          id?: string;
          is_commissioner?: boolean;
          is_owner?: boolean;
          league_id: string;
          metadata?: NonNullable<Json>;
          sleeper_user_id: string;
          team_name?: string | null;
          updated_at?: string;
        };
        Update: {
          avatar?: string | null;
          created_at?: string;
          display_name?: string | null;
          id?: string;
          is_commissioner?: boolean;
          is_owner?: boolean;
          league_id?: string;
          metadata?: NonNullable<Json>;
          sleeper_user_id?: string;
          team_name?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "league_users_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      league_view_alert_sends: {
        Row: {
          cap_key: string;
          last_refusal_count: number;
          last_sent_at: string;
        };
        ComputedFields: never;
        Insert: {
          cap_key: string;
          last_refusal_count?: number;
          last_sent_at: string;
        };
        Update: {
          cap_key?: string;
          last_refusal_count?: number;
          last_sent_at?: string;
        };
        Relationships: [];
      };
      league_view_alert_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      league_view_refusals: {
        Row: {
          audience: string;
          hour_bucket: string;
          reason: string;
          refusal_count: number;
          sleeper_league_id: string;
        };
        ComputedFields: never;
        Insert: {
          audience: string;
          hour_bucket: string;
          reason: string;
          refusal_count?: number;
          sleeper_league_id: string;
        };
        Update: {
          audience?: string;
          hour_bucket?: string;
          reason?: string;
          refusal_count?: number;
          sleeper_league_id?: string;
        };
        Relationships: [];
      };
      leagues: {
        Row: {
          capture_attempted_at: string | null;
          capture_completed_at: string | null;
          capture_error: string | null;
          created_at: string;
          format_config_id: string | null;
          frozen_at: string | null;
          id: string;
          last_pulsed_at: string | null;
          manager_ledger_attempted_at: string | null;
          manager_ledger_detail: string | null;
          manager_ledger_status: string | null;
          manager_ledger_succeeded_at: string | null;
          metadata: NonNullable<Json>;
          name: string;
          positional_war_attempted_at: string | null;
          positional_war_detail: string | null;
          positional_war_status: string | null;
          positional_war_succeeded_at: string | null;
          power_pulse_attempted_at: string | null;
          power_pulse_detail: string | null;
          power_pulse_status: string | null;
          power_pulse_succeeded_at: string | null;
          pulse_error: string | null;
          pulse_status: string;
          roster_positions: NonNullable<Json>;
          rosters_changed_at: string | null;
          scoring_settings: NonNullable<Json>;
          season: number;
          sleeper_league_id: string;
          sleeper_missing_since: string | null;
          sport: string;
          status: string | null;
          total_rosters: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          capture_attempted_at?: string | null;
          capture_completed_at?: string | null;
          capture_error?: string | null;
          created_at?: string;
          format_config_id?: string | null;
          frozen_at?: string | null;
          id?: string;
          last_pulsed_at?: string | null;
          manager_ledger_attempted_at?: string | null;
          manager_ledger_detail?: string | null;
          manager_ledger_status?: string | null;
          manager_ledger_succeeded_at?: string | null;
          metadata?: NonNullable<Json>;
          name: string;
          positional_war_attempted_at?: string | null;
          positional_war_detail?: string | null;
          positional_war_status?: string | null;
          positional_war_succeeded_at?: string | null;
          power_pulse_attempted_at?: string | null;
          power_pulse_detail?: string | null;
          power_pulse_status?: string | null;
          power_pulse_succeeded_at?: string | null;
          pulse_error?: string | null;
          pulse_status?: string;
          roster_positions?: NonNullable<Json>;
          rosters_changed_at?: string | null;
          scoring_settings?: NonNullable<Json>;
          season: number;
          sleeper_league_id: string;
          sleeper_missing_since?: string | null;
          sport?: string;
          status?: string | null;
          total_rosters?: number | null;
          updated_at?: string;
        };
        Update: {
          capture_attempted_at?: string | null;
          capture_completed_at?: string | null;
          capture_error?: string | null;
          created_at?: string;
          format_config_id?: string | null;
          frozen_at?: string | null;
          id?: string;
          last_pulsed_at?: string | null;
          manager_ledger_attempted_at?: string | null;
          manager_ledger_detail?: string | null;
          manager_ledger_status?: string | null;
          manager_ledger_succeeded_at?: string | null;
          metadata?: NonNullable<Json>;
          name?: string;
          positional_war_attempted_at?: string | null;
          positional_war_detail?: string | null;
          positional_war_status?: string | null;
          positional_war_succeeded_at?: string | null;
          power_pulse_attempted_at?: string | null;
          power_pulse_detail?: string | null;
          power_pulse_status?: string | null;
          power_pulse_succeeded_at?: string | null;
          pulse_error?: string | null;
          pulse_status?: string;
          roster_positions?: NonNullable<Json>;
          rosters_changed_at?: string | null;
          scoring_settings?: NonNullable<Json>;
          season?: number;
          sleeper_league_id?: string;
          sleeper_missing_since?: string | null;
          sport?: string;
          status?: string | null;
          total_rosters?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "leagues_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      legacy_article_redirects: {
        Row: {
          article_slug: string;
          created_at: string;
          relay_slug: string;
        };
        ComputedFields: never;
        Insert: {
          article_slug: string;
          created_at?: string;
          relay_slug: string;
        };
        Update: {
          article_slug?: string;
          created_at?: string;
          relay_slug?: string;
        };
        Relationships: [];
      };
      long_shot_answer_tallies: {
        Row: {
          count: number;
          player_id: string;
          prompt_id: string;
        };
        ComputedFields: never;
        Insert: {
          count?: number;
          player_id: string;
          prompt_id: string;
        };
        Update: {
          count?: number;
          player_id?: string;
          prompt_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "long_shot_answer_tallies_prompt_id_fkey";
            columns: ["prompt_id"];
            isOneToOne: false;
            referencedRelation: "long_shot_prompts";
            referencedColumns: ["id"];
          },
        ];
      };
      long_shot_answers: {
        Row: {
          answered_at: string | null;
          attempt_id: string;
          correct: boolean | null;
          id: string;
          lone_signal: boolean;
          player_id: string | null;
          points: number;
          position: number;
          prompt_id: string;
          served_at: string;
          state: string;
          tier: string | null;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          attempt_id: string;
          correct?: boolean | null;
          id?: string;
          lone_signal?: boolean;
          player_id?: string | null;
          points?: number;
          position: number;
          prompt_id: string;
          served_at?: string;
          state?: string;
          tier?: string | null;
        };
        Update: {
          answered_at?: string | null;
          attempt_id?: string;
          correct?: boolean | null;
          id?: string;
          lone_signal?: boolean;
          player_id?: string | null;
          points?: number;
          position?: number;
          prompt_id?: string;
          served_at?: string;
          state?: string;
          tier?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "long_shot_answers_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: false;
            referencedRelation: "long_shot_attempts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "long_shot_answers_prompt_id_fkey";
            columns: ["prompt_id"];
            isOneToOne: false;
            referencedRelation: "long_shot_prompts";
            referencedColumns: ["id"];
          },
        ];
      };
      long_shot_attempts: {
        Row: {
          base_points: number;
          bonus_points: number;
          completed_at: string | null;
          current_position: number;
          game_date: string;
          id: string;
          mode: string;
          puzzle_id: string;
          settled_at: string | null;
          started_at: string;
          stats_recorded_at: string | null;
          status: string;
          timer_seconds: number | null;
          total_points: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          base_points?: number;
          bonus_points?: number;
          completed_at?: string | null;
          current_position?: number;
          game_date: string;
          id?: string;
          mode: string;
          puzzle_id: string;
          settled_at?: string | null;
          started_at?: string;
          stats_recorded_at?: string | null;
          status?: string;
          timer_seconds?: number | null;
          total_points?: number;
          user_id: string;
        };
        Update: {
          base_points?: number;
          bonus_points?: number;
          completed_at?: string | null;
          current_position?: number;
          game_date?: string;
          id?: string;
          mode?: string;
          puzzle_id?: string;
          settled_at?: string | null;
          started_at?: string;
          stats_recorded_at?: string | null;
          status?: string;
          timer_seconds?: number | null;
          total_points?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "long_shot_attempts_puzzle_id_fkey";
            columns: ["puzzle_id"];
            isOneToOne: false;
            referencedRelation: "long_shot_puzzles";
            referencedColumns: ["id"];
          },
        ];
      };
      long_shot_prompts: {
        Row: {
          answer_count: number;
          answered_total: number;
          answers: NonNullable<Json>;
          id: string;
          params: NonNullable<Json>;
          position: number;
          prompt_text: string;
          puzzle_id: string;
          template_key: string;
        };
        ComputedFields: never;
        Insert: {
          answer_count: number;
          answered_total?: number;
          answers: NonNullable<Json>;
          id?: string;
          params?: NonNullable<Json>;
          position: number;
          prompt_text: string;
          puzzle_id: string;
          template_key: string;
        };
        Update: {
          answer_count?: number;
          answered_total?: number;
          answers?: NonNullable<Json>;
          id?: string;
          params?: NonNullable<Json>;
          position?: number;
          prompt_text?: string;
          puzzle_id?: string;
          template_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "long_shot_prompts_puzzle_id_fkey";
            columns: ["puzzle_id"];
            isOneToOne: false;
            referencedRelation: "long_shot_puzzles";
            referencedColumns: ["id"];
          },
        ];
      };
      long_shot_puzzles: {
        Row: {
          completed_attempts: number;
          game_date: string;
          generated_at: string;
          generated_by: string;
          id: string;
          model_version: number;
          prompt_count: number;
          seed_salt: number;
          settled_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          completed_attempts?: number;
          game_date: string;
          generated_at?: string;
          generated_by: string;
          id?: string;
          model_version?: number;
          prompt_count: number;
          seed_salt?: number;
          settled_at?: string | null;
          status?: string;
        };
        Update: {
          completed_attempts?: number;
          game_date?: string;
          generated_at?: string;
          generated_by?: string;
          id?: string;
          model_version?: number;
          prompt_count?: number;
          seed_salt?: number;
          settled_at?: string | null;
          status?: string;
        };
        Relationships: [];
      };
      long_shot_settings: {
        Row: {
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      long_shot_user_stats: {
        Row: {
          best_day_points: number;
          best_streak: number;
          current_streak: number;
          days_played: number;
          first_completed_at: string | null;
          hidden_at: string | null;
          hidden_from_leaderboards: boolean;
          hidden_reason: string | null;
          last_completed_date: string | null;
          lone_signals: number;
          long_shots: number;
          total_points: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          best_day_points?: number;
          best_streak?: number;
          current_streak?: number;
          days_played?: number;
          first_completed_at?: string | null;
          hidden_at?: string | null;
          hidden_from_leaderboards?: boolean;
          hidden_reason?: string | null;
          last_completed_date?: string | null;
          lone_signals?: number;
          long_shots?: number;
          total_points?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          best_day_points?: number;
          best_streak?: number;
          current_streak?: number;
          days_played?: number;
          first_completed_at?: string | null;
          hidden_at?: string | null;
          hidden_from_leaderboards?: boolean;
          hidden_reason?: string | null;
          last_completed_date?: string | null;
          lone_signals?: number;
          long_shots?: number;
          total_points?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      manager_pulse_cache: {
        Row: {
          dynasty_seasons_counted: number;
          fingerprint: string;
          generated_at: string;
          id: string;
          league_seasons_counted: number;
          metadata: NonNullable<Json>;
          model_version: string;
          redraft_seasons_counted: number;
          report: NonNullable<Json>;
          season_from: number;
          season_to: number;
          sleeper_handle: string | null;
          sleeper_user_id: string;
        };
        ComputedFields: never;
        Insert: {
          dynasty_seasons_counted?: number;
          fingerprint: string;
          generated_at?: string;
          id?: string;
          league_seasons_counted?: number;
          metadata?: NonNullable<Json>;
          model_version: string;
          redraft_seasons_counted?: number;
          report: NonNullable<Json>;
          season_from: number;
          season_to: number;
          sleeper_handle?: string | null;
          sleeper_user_id: string;
        };
        Update: {
          dynasty_seasons_counted?: number;
          fingerprint?: string;
          generated_at?: string;
          id?: string;
          league_seasons_counted?: number;
          metadata?: NonNullable<Json>;
          model_version?: string;
          redraft_seasons_counted?: number;
          report?: NonNullable<Json>;
          season_from?: number;
          season_to?: number;
          sleeper_handle?: string | null;
          sleeper_user_id?: string;
        };
        Relationships: [];
      };
      manager_pulse_live_reports: {
        Row: {
          computed_at: string;
          coverage: number;
          coverage_total: number;
          model_version: string;
          report: NonNullable<Json>;
          season_from: number;
          season_to: number;
          sleeper_user_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          computed_at?: string;
          coverage?: number;
          coverage_total?: number;
          model_version: string;
          report: NonNullable<Json>;
          season_from: number;
          season_to: number;
          sleeper_user_id: string;
          version?: number;
        };
        Update: {
          computed_at?: string;
          coverage?: number;
          coverage_total?: number;
          model_version?: string;
          report?: NonNullable<Json>;
          season_from?: number;
          season_to?: number;
          sleeper_user_id?: string;
          version?: number;
        };
        Relationships: [];
      };
      manager_pulse_run_errors: {
        Row: {
          created_at: string;
          message: string;
          run_id: string;
          stack: string | null;
          stage: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          message: string;
          run_id: string;
          stack?: string | null;
          stage?: string;
        };
        Update: {
          created_at?: string;
          message?: string;
          run_id?: string;
          stack?: string | null;
          stage?: string;
        };
        Relationships: [
          {
            foreignKeyName: "manager_pulse_run_errors_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: true;
            referencedRelation: "manager_pulse_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      manager_pulse_run_leagues: {
        Row: {
          created_at: string;
          detail: string | null;
          id: string;
          job_id: string | null;
          league_category: string | null;
          league_name: string | null;
          run_id: string;
          season: number;
          sleeper_league_id: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          detail?: string | null;
          id?: string;
          job_id?: string | null;
          league_category?: string | null;
          league_name?: string | null;
          run_id: string;
          season: number;
          sleeper_league_id: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          detail?: string | null;
          id?: string;
          job_id?: string | null;
          league_category?: string | null;
          league_name?: string | null;
          run_id?: string;
          season?: number;
          sleeper_league_id?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "manager_pulse_run_leagues_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "league_sync_jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "manager_pulse_run_leagues_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "manager_pulse_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      manager_pulse_runs: {
        Row: {
          completed_at: string | null;
          counts_against_cooldown: boolean;
          detail: string | null;
          id: string;
          leagues_charged: number;
          leagues_done: number;
          leagues_failed: number;
          leagues_skipped: number;
          leagues_total: number;
          live_checkpoint_at: string | null;
          live_checkpoint_done: number;
          requested_at: string;
          season_from: number;
          season_to: number;
          sleeper_handle: string | null;
          sleeper_user_id: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          completed_at?: string | null;
          counts_against_cooldown?: boolean;
          detail?: string | null;
          id?: string;
          leagues_charged?: number;
          leagues_done?: number;
          leagues_failed?: number;
          leagues_skipped?: number;
          leagues_total?: number;
          live_checkpoint_at?: string | null;
          live_checkpoint_done?: number;
          requested_at?: string;
          season_from: number;
          season_to: number;
          sleeper_handle?: string | null;
          sleeper_user_id: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          completed_at?: string | null;
          counts_against_cooldown?: boolean;
          detail?: string | null;
          id?: string;
          leagues_charged?: number;
          leagues_done?: number;
          leagues_failed?: number;
          leagues_skipped?: number;
          leagues_total?: number;
          live_checkpoint_at?: string | null;
          live_checkpoint_done?: number;
          requested_at?: string;
          season_from?: number;
          season_to?: number;
          sleeper_handle?: string | null;
          sleeper_user_id?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      manager_pulse_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      manager_pulse_tendencies: {
        Row: {
          dynasty_sample: number;
          generated_at: string;
          model_version: string;
          redraft_sample: number;
          season_from: number | null;
          season_to: number | null;
          seasons_covered: number;
          sleeper_handle: string | null;
          sleeper_user_id: string;
          tendency: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          dynasty_sample?: number;
          generated_at?: string;
          model_version: string;
          redraft_sample?: number;
          season_from?: number | null;
          season_to?: number | null;
          seasons_covered?: number;
          sleeper_handle?: string | null;
          sleeper_user_id: string;
          tendency: NonNullable<Json>;
        };
        Update: {
          dynasty_sample?: number;
          generated_at?: string;
          model_version?: string;
          redraft_sample?: number;
          season_from?: number | null;
          season_to?: number | null;
          seasons_covered?: number;
          sleeper_handle?: string | null;
          sleeper_user_id?: string;
          tendency?: NonNullable<Json>;
        };
        Relationships: [];
      };
      market_signal_runs: {
        Row: {
          as_of_day: string;
          changes_written: number;
          duration_ms: number;
          format_config_id: string;
          id: string;
          ran_at: string;
          rows_written: number;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          as_of_day: string;
          changes_written: number;
          duration_ms: number;
          format_config_id: string;
          id?: string;
          ran_at?: string;
          rows_written: number;
          source: string;
        };
        Update: {
          as_of_day?: string;
          changes_written?: number;
          duration_ms?: number;
          format_config_id?: string;
          id?: string;
          ran_at?: string;
          rows_written?: number;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "market_signal_runs_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      market_signal_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      membership_events: {
        Row: {
          actor: string;
          actor_user_id: string | null;
          created_at: string;
          data: Json | null;
          id: string;
          kind: string;
          note: string | null;
          order_id: string | null;
          period_id: string | null;
          subscription_id: string | null;
          title: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          actor_user_id?: string | null;
          created_at?: string;
          data?: Json | null;
          id?: string;
          kind: string;
          note?: string | null;
          order_id?: string | null;
          period_id?: string | null;
          subscription_id?: string | null;
          title: string;
          user_id?: string | null;
        };
        Update: {
          actor?: string;
          actor_user_id?: string | null;
          created_at?: string;
          data?: Json | null;
          id?: string;
          kind?: string;
          note?: string | null;
          order_id?: string | null;
          period_id?: string | null;
          subscription_id?: string | null;
          title?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "membership_events_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "membership_events_period_id_fkey";
            columns: ["period_id"];
            isOneToOne: false;
            referencedRelation: "membership_periods";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "membership_events_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "membership_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      membership_periods: {
        Row: {
          created_at: string;
          ends_at: string;
          id: string;
          order_id: string | null;
          plan: string;
          reminders_sent: string[];
          replaced_by_order_id: string | null;
          revoked_at: string | null;
          revoked_reason: string | null;
          season_year: number | null;
          source: string;
          starts_at: string;
          subscription_id: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ends_at: string;
          id?: string;
          order_id?: string | null;
          plan: string;
          reminders_sent?: string[];
          replaced_by_order_id?: string | null;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          season_year?: number | null;
          source: string;
          starts_at: string;
          subscription_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          ends_at?: string;
          id?: string;
          order_id?: string | null;
          plan?: string;
          reminders_sent?: string[];
          replaced_by_order_id?: string | null;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          season_year?: number | null;
          source?: string;
          starts_at?: string;
          subscription_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "membership_periods_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "membership_periods_replaced_by_order_id_fkey";
            columns: ["replaced_by_order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "membership_periods_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "membership_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      membership_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      membership_subscriptions: {
        Row: {
          cancel_at_period_end: boolean;
          cancel_reason: string | null;
          cancel_requested_at: string | null;
          canceled_at: string | null;
          coupon_code: string | null;
          coupon_id: string | null;
          created_at: string;
          current_period_end: string | null;
          id: string;
          livemode: boolean | null;
          metadata: Json | null;
          origin_order_id: string | null;
          past_due_since: string | null;
          plan: string;
          renewal_amount_cents: number;
          renewal_held_at: string | null;
          renewal_list_cents: number;
          renewal_reminder_sent_for: string | null;
          status: string;
          stripe_customer_id: string | null;
          stripe_subscription_id: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          cancel_at_period_end?: boolean;
          cancel_reason?: string | null;
          cancel_requested_at?: string | null;
          canceled_at?: string | null;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          current_period_end?: string | null;
          id?: string;
          livemode?: boolean | null;
          metadata?: Json | null;
          origin_order_id?: string | null;
          past_due_since?: string | null;
          plan: string;
          renewal_amount_cents: number;
          renewal_held_at?: string | null;
          renewal_list_cents: number;
          renewal_reminder_sent_for?: string | null;
          status?: string;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          cancel_at_period_end?: boolean;
          cancel_reason?: string | null;
          cancel_requested_at?: string | null;
          canceled_at?: string | null;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          current_period_end?: string | null;
          id?: string;
          livemode?: boolean | null;
          metadata?: Json | null;
          origin_order_id?: string | null;
          past_due_since?: string | null;
          plan?: string;
          renewal_amount_cents?: number;
          renewal_held_at?: string | null;
          renewal_list_cents?: number;
          renewal_reminder_sent_for?: string | null;
          status?: string;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "membership_subscriptions_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "membership_subscriptions_origin_order_id_fkey";
            columns: ["origin_order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_member_views: {
        Row: {
          announce_chat: string;
          announce_clock: boolean;
          announce_picks: string;
          announce_shortcut: boolean;
          confirm_draft: boolean;
          created_at: string;
          imported_at: string | null;
          imported_label: string | null;
          imported_player_ids: string[] | null;
          imported_tier_breaks: number[] | null;
          imported_tier_labels: Json | null;
          last_seen_at: string | null;
          member_id: string;
          member_key: string;
          order_board_id: string | null;
          order_format_slug: string | null;
          order_id: string;
          queue: string[];
          room_id: string;
          tray_stop: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          announce_chat?: string;
          announce_clock?: boolean;
          announce_picks?: string;
          announce_shortcut?: boolean;
          confirm_draft?: boolean;
          created_at?: string;
          imported_at?: string | null;
          imported_label?: string | null;
          imported_player_ids?: string[] | null;
          imported_tier_breaks?: number[] | null;
          imported_tier_labels?: Json | null;
          last_seen_at?: string | null;
          member_id: string;
          member_key?: string;
          order_board_id?: string | null;
          order_format_slug?: string | null;
          order_id?: string;
          queue?: string[];
          room_id: string;
          tray_stop?: string | null;
          updated_at?: string;
        };
        Update: {
          announce_chat?: string;
          announce_clock?: boolean;
          announce_picks?: string;
          announce_shortcut?: boolean;
          confirm_draft?: boolean;
          created_at?: string;
          imported_at?: string | null;
          imported_label?: string | null;
          imported_player_ids?: string[] | null;
          imported_tier_breaks?: number[] | null;
          imported_tier_labels?: Json | null;
          last_seen_at?: string | null;
          member_id?: string;
          member_key?: string;
          order_board_id?: string | null;
          order_format_slug?: string | null;
          order_id?: string;
          queue?: string[];
          room_id?: string;
          tray_stop?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_member_views_order_board_id_fkey";
            columns: ["order_board_id"];
            isOneToOne: false;
            referencedRelation: "user_ranking_boards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mock_draft_member_views_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "mock_draft_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_message_reports: {
        Row: {
          created_at: string;
          id: string;
          message_id: string;
          reason: string | null;
          reporter_id: string | null;
          resolution: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          message_id: string;
          reason?: string | null;
          reporter_id?: string | null;
          resolution?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          message_id?: string;
          reason?: string | null;
          reporter_id?: string | null;
          resolution?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_message_reports_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "mock_draft_messages";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_messages: {
        Row: {
          badge_label: string | null;
          badge_role_name: string | null;
          badge_style: string | null;
          body: string;
          created_at: string;
          id: string;
          is_system: boolean;
          removed_at: string | null;
          removed_by: string | null;
          room_id: string;
          sender_id: string | null;
          sender_key: string | null;
          sender_name: string | null;
          sender_seat: number | null;
        };
        ComputedFields: never;
        Insert: {
          badge_label?: string | null;
          badge_role_name?: string | null;
          badge_style?: string | null;
          body: string;
          created_at?: string;
          id?: string;
          is_system?: boolean;
          removed_at?: string | null;
          removed_by?: string | null;
          room_id: string;
          sender_id?: string | null;
          sender_key?: string | null;
          sender_name?: string | null;
          sender_seat?: number | null;
        };
        Update: {
          badge_label?: string | null;
          badge_role_name?: string | null;
          badge_style?: string | null;
          body?: string;
          created_at?: string;
          id?: string;
          is_system?: boolean;
          removed_at?: string | null;
          removed_by?: string | null;
          room_id?: string;
          sender_id?: string | null;
          sender_key?: string | null;
          sender_name?: string | null;
          sender_seat?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_messages_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "mock_draft_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_mutes: {
        Row: {
          created_at: string;
          member_id: string;
          member_key: string;
          muted_by: string | null;
          room_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          member_id: string;
          member_key: string;
          muted_by?: string | null;
          room_id: string;
        };
        Update: {
          created_at?: string;
          member_id?: string;
          member_key?: string;
          muted_by?: string | null;
          room_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_mutes_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "mock_draft_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_picks: {
        Row: {
          adp: number | null;
          adp_as_of: string | null;
          changed: boolean;
          created_at: string;
          made_by: string;
          nfl_team: string | null;
          overall_rank: number | null;
          pick_no: number;
          picked_at: string;
          player_age: number | null;
          player_id: string | null;
          player_name: string | null;
          player_position: string | null;
          rookie_class_year: number | null;
          room_id: string;
          round: number;
          seat: number;
          seq: number;
          updated_at: string;
          value: number | null;
        };
        ComputedFields: never;
        Insert: {
          adp?: number | null;
          adp_as_of?: string | null;
          changed?: boolean;
          created_at?: string;
          made_by: string;
          nfl_team?: string | null;
          overall_rank?: number | null;
          pick_no: number;
          picked_at?: string;
          player_age?: number | null;
          player_id?: string | null;
          player_name?: string | null;
          player_position?: string | null;
          rookie_class_year?: number | null;
          room_id: string;
          round: number;
          seat: number;
          seq: number;
          updated_at?: string;
          value?: number | null;
        };
        Update: {
          adp?: number | null;
          adp_as_of?: string | null;
          changed?: boolean;
          created_at?: string;
          made_by?: string;
          nfl_team?: string | null;
          overall_rank?: number | null;
          pick_no?: number;
          picked_at?: string;
          player_age?: number | null;
          player_id?: string | null;
          player_name?: string | null;
          player_position?: string | null;
          rookie_class_year?: number | null;
          room_id?: string;
          round?: number;
          seat?: number;
          seq?: number;
          updated_at?: string;
          value?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_picks_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mock_draft_picks_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "mock_draft_rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mock_draft_picks_seat_fkey";
            columns: ["room_id", "seat"];
            isOneToOne: false;
            referencedRelation: "mock_draft_seats";
            referencedColumns: ["room_id", "seat"];
          },
        ];
      };
      mock_draft_public_boards: {
        Row: {
          board_id: string;
          label: string;
          published_at: string;
          publisher_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          board_id: string;
          label: string;
          published_at?: string;
          publisher_id: string;
          updated_at?: string;
        };
        Update: {
          board_id?: string;
          label?: string;
          published_at?: string;
          publisher_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_public_boards_board_id_fkey";
            columns: ["board_id"];
            isOneToOne: true;
            referencedRelation: "user_ranking_boards";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_removals: {
        Row: {
          created_at: string;
          member_id: string;
          room_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          member_id: string;
          room_id: string;
        };
        Update: {
          created_at?: string;
          member_id?: string;
          room_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_removals_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "mock_draft_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_room_events: {
        Row: {
          action: string;
          actor_id: string | null;
          actor_seat: number | null;
          created_at: string;
          detail: NonNullable<Json>;
          id: string;
          room_id: string;
          room_version: number;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          actor_seat?: number | null;
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          room_id: string;
          room_version: number;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          actor_seat?: number | null;
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          room_id?: string;
          room_version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_room_events_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "mock_draft_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_room_pools: {
        Row: {
          adp_as_of: string | null;
          captured_at: string;
          pool: NonNullable<Json>;
          projection_source: string;
          room_id: string;
        };
        ComputedFields: never;
        Insert: {
          adp_as_of?: string | null;
          captured_at?: string;
          pool: NonNullable<Json>;
          projection_source: string;
          room_id: string;
        };
        Update: {
          adp_as_of?: string | null;
          captured_at?: string;
          pool?: NonNullable<Json>;
          projection_source?: string;
          room_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_room_pools_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: true;
            referencedRelation: "mock_draft_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_rooms: {
        Row: {
          chat: boolean;
          closed_at: string | null;
          completed_at: string | null;
          cpu_autopick: boolean;
          cpu_pick_speed_seconds: number;
          cpu_weights: Json | null;
          created_at: string;
          created_by: string | null;
          current_pick_no: number | null;
          draft_kind: string;
          draft_order: string;
          format_slug: string;
          id: string;
          last_activity_at: string;
          lease_expires_at: string | null;
          lease_token: string | null;
          lineup: NonNullable<Json>;
          name: string;
          owner_id: string | null;
          paused_remaining_ms: number | null;
          pick_deadline_at: string | null;
          pick_seq: number;
          pick_timer_seconds: number | null;
          projection_source: string | null;
          results: Json | null;
          rookie_class_year: number | null;
          rookie_pick_values: number[] | null;
          rookie_picks: boolean;
          rookie_rounds: number;
          rounds: number;
          seat_order: string;
          share_code: string;
          started_at: string | null;
          status: string;
          teams: number;
          updated_at: string;
          version: number;
          watch: string;
          mock_draft_int_chat_closes_at: string | null;
          mock_draft_int_next_pick: number | null;
        };
        ComputedFields:
          "mock_draft_int_chat_closes_at" | "mock_draft_int_next_pick";
        Insert: {
          chat: boolean;
          closed_at?: string | null;
          completed_at?: string | null;
          cpu_autopick: boolean;
          cpu_pick_speed_seconds: number;
          cpu_weights?: Json | null;
          created_at?: string;
          created_by?: string | null;
          current_pick_no?: number | null;
          draft_kind: string;
          draft_order: string;
          format_slug: string;
          id?: string;
          last_activity_at?: string;
          lease_expires_at?: string | null;
          lease_token?: string | null;
          lineup: NonNullable<Json>;
          name: string;
          owner_id?: string | null;
          paused_remaining_ms?: number | null;
          pick_deadline_at?: string | null;
          pick_seq?: number;
          pick_timer_seconds?: number | null;
          projection_source?: string | null;
          results?: Json | null;
          rookie_class_year?: number | null;
          rookie_pick_values?: number[] | null;
          rookie_picks: boolean;
          rookie_rounds: number;
          rounds: number;
          seat_order: string;
          share_code: string;
          started_at?: string | null;
          status?: string;
          teams: number;
          updated_at?: string;
          version?: number;
          watch: string;
        };
        Update: {
          chat?: boolean;
          closed_at?: string | null;
          completed_at?: string | null;
          cpu_autopick?: boolean;
          cpu_pick_speed_seconds?: number;
          cpu_weights?: Json | null;
          created_at?: string;
          created_by?: string | null;
          current_pick_no?: number | null;
          draft_kind?: string;
          draft_order?: string;
          format_slug?: string;
          id?: string;
          last_activity_at?: string;
          lease_expires_at?: string | null;
          lease_token?: string | null;
          lineup?: NonNullable<Json>;
          name?: string;
          owner_id?: string | null;
          paused_remaining_ms?: number | null;
          pick_deadline_at?: string | null;
          pick_seq?: number;
          pick_timer_seconds?: number | null;
          projection_source?: string | null;
          results?: Json | null;
          rookie_class_year?: number | null;
          rookie_pick_values?: number[] | null;
          rookie_picks?: boolean;
          rookie_rounds?: number;
          rounds?: number;
          seat_order?: string;
          share_code?: string;
          started_at?: string | null;
          status?: string;
          teams?: number;
          updated_at?: string;
          version?: number;
          watch?: string;
        };
        Relationships: [];
      };
      mock_draft_seats: {
        Row: {
          autopick: boolean;
          badge_label: string | null;
          badge_role_name: string | null;
          badge_style: string | null;
          consecutive_timeouts: number;
          cpu_plan: string | null;
          created_at: string;
          display_name: string | null;
          is_computer: boolean;
          last_seen_at: string | null;
          member_id: string | null;
          member_key: string | null;
          resolved_cpu_plan: string | null;
          room_id: string;
          seat: number;
          team_name: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          autopick?: boolean;
          badge_label?: string | null;
          badge_role_name?: string | null;
          badge_style?: string | null;
          consecutive_timeouts?: number;
          cpu_plan?: string | null;
          created_at?: string;
          display_name?: string | null;
          is_computer?: boolean;
          last_seen_at?: string | null;
          member_id?: string | null;
          member_key?: string | null;
          resolved_cpu_plan?: string | null;
          room_id: string;
          seat: number;
          team_name?: string | null;
          updated_at?: string;
        };
        Update: {
          autopick?: boolean;
          badge_label?: string | null;
          badge_role_name?: string | null;
          badge_style?: string | null;
          consecutive_timeouts?: number;
          cpu_plan?: string | null;
          created_at?: string;
          display_name?: string | null;
          is_computer?: boolean;
          last_seen_at?: string | null;
          member_id?: string | null;
          member_key?: string | null;
          resolved_cpu_plan?: string | null;
          room_id?: string;
          seat?: number;
          team_name?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_seats_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "mock_draft_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      mock_draft_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      mock_draft_shares: {
        Row: {
          created_at: string;
          id: string;
          member_id: string;
          room_id: string;
          seat: number;
          shown_name: string;
          token: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          member_id: string;
          room_id: string;
          seat: number;
          shown_name: string;
          token: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          member_id?: string;
          room_id?: string;
          seat?: number;
          shown_name?: string;
          token?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mock_draft_shares_room_id_seat_fkey";
            columns: ["room_id", "seat"];
            isOneToOne: true;
            referencedRelation: "mock_draft_seats";
            referencedColumns: ["room_id", "seat"];
          },
        ];
      };
      news_categories: {
        Row: {
          created_at: string;
          description: string | null;
          discord_role_ids: string[];
          display_order: number;
          id: string;
          is_active: boolean;
          name: string;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          discord_role_ids?: string[];
          display_order?: number;
          id?: string;
          is_active?: boolean;
          name: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          discord_role_ids?: string[];
          display_order?: number;
          id?: string;
          is_active?: boolean;
          name?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      news_ingestions: {
        Row: {
          ai_result: Json | null;
          article_id: string | null;
          author_handle: string | null;
          context_score: number | null;
          created_at: string;
          deletion_checked_at: string | null;
          discord_message_id: string | null;
          discord_webhook_id: string | null;
          event_key: string | null;
          external_url: string | null;
          filter_detail: Json | null;
          filter_reason: string | null;
          id: string;
          is_revision: boolean;
          media: Json | null;
          metadata: NonNullable<Json>;
          processed_at: string | null;
          quoted: Json | null;
          retweeted: Json | null;
          revision_of_ingestion_id: string | null;
          source_external_id: string;
          source_external_ids: string[];
          source_id: string;
          source_type: string;
          status: string;
          text: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_result?: Json | null;
          article_id?: string | null;
          author_handle?: string | null;
          context_score?: number | null;
          created_at?: string;
          deletion_checked_at?: string | null;
          discord_message_id?: string | null;
          discord_webhook_id?: string | null;
          event_key?: string | null;
          external_url?: string | null;
          filter_detail?: Json | null;
          filter_reason?: string | null;
          id?: string;
          is_revision?: boolean;
          media?: Json | null;
          metadata?: NonNullable<Json>;
          processed_at?: string | null;
          quoted?: Json | null;
          retweeted?: Json | null;
          revision_of_ingestion_id?: string | null;
          source_external_id: string;
          source_external_ids?: string[];
          source_id: string;
          source_type?: string;
          status?: string;
          text?: string | null;
        };
        Update: {
          ai_result?: Json | null;
          article_id?: string | null;
          author_handle?: string | null;
          context_score?: number | null;
          created_at?: string;
          deletion_checked_at?: string | null;
          discord_message_id?: string | null;
          discord_webhook_id?: string | null;
          event_key?: string | null;
          external_url?: string | null;
          filter_detail?: Json | null;
          filter_reason?: string | null;
          id?: string;
          is_revision?: boolean;
          media?: Json | null;
          metadata?: NonNullable<Json>;
          processed_at?: string | null;
          quoted?: Json | null;
          retweeted?: Json | null;
          revision_of_ingestion_id?: string | null;
          source_external_id?: string;
          source_external_ids?: string[];
          source_id?: string;
          source_type?: string;
          status?: string;
          text?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "news_ingestions_article_id_fkey";
            columns: ["article_id"];
            isOneToOne: false;
            referencedRelation: "articles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "news_ingestions_discord_webhook_id_fkey";
            columns: ["discord_webhook_id"];
            isOneToOne: false;
            referencedRelation: "discord_webhooks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "news_ingestions_revision_of_ingestion_id_fkey";
            columns: ["revision_of_ingestion_id"];
            isOneToOne: false;
            referencedRelation: "news_ingestions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "news_ingestions_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "news_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      news_items: {
        Row: {
          ai_summary: string | null;
          body: string | null;
          headline: string;
          id: string;
          impact_score: number | null;
          ingested_at: string;
          metadata: Json | null;
          player_id: string | null;
          published_at: string | null;
          source_name: string | null;
          source_url: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_summary?: string | null;
          body?: string | null;
          headline: string;
          id?: string;
          impact_score?: number | null;
          ingested_at?: string;
          metadata?: Json | null;
          player_id?: string | null;
          published_at?: string | null;
          source_name?: string | null;
          source_url?: string | null;
        };
        Update: {
          ai_summary?: string | null;
          body?: string | null;
          headline?: string;
          id?: string;
          impact_score?: number | null;
          ingested_at?: string;
          metadata?: Json | null;
          player_id?: string | null;
          published_at?: string | null;
          source_name?: string | null;
          source_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "news_items_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      news_sources: {
        Row: {
          admin_label: string;
          created_at: string;
          external_account_id: string | null;
          handle: string;
          id: string;
          is_active: boolean;
          last_cursor: string | null;
          last_poll_error: string | null;
          last_poll_status: string | null;
          last_polled_at: string | null;
          metadata: NonNullable<Json>;
          source_type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admin_label: string;
          created_at?: string;
          external_account_id?: string | null;
          handle: string;
          id?: string;
          is_active?: boolean;
          last_cursor?: string | null;
          last_poll_error?: string | null;
          last_poll_status?: string | null;
          last_polled_at?: string | null;
          metadata?: NonNullable<Json>;
          source_type?: string;
          updated_at?: string;
        };
        Update: {
          admin_label?: string;
          created_at?: string;
          external_account_id?: string | null;
          handle?: string;
          id?: string;
          is_active?: boolean;
          last_cursor?: string | null;
          last_poll_error?: string | null;
          last_poll_status?: string | null;
          last_polled_at?: string | null;
          metadata?: NonNullable<Json>;
          source_type?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      nfl_defense_vs_position: {
        Row: {
          adjusted_multiplier: number | null;
          adjusted_points_allowed_per_game: number | null;
          computed_at: string;
          games_sampled: number;
          generosity_rank: number | null;
          league_average: number;
          multiplier: number;
          points_allowed_per_game: number;
          position: string;
          scoring: string;
          season: number;
          shrunk_multiplier: number | null;
          team: string;
        };
        ComputedFields: never;
        Insert: {
          adjusted_multiplier?: number | null;
          adjusted_points_allowed_per_game?: number | null;
          computed_at?: string;
          games_sampled: number;
          generosity_rank?: number | null;
          league_average: number;
          multiplier: number;
          points_allowed_per_game: number;
          position: string;
          scoring: string;
          season: number;
          shrunk_multiplier?: number | null;
          team: string;
        };
        Update: {
          adjusted_multiplier?: number | null;
          adjusted_points_allowed_per_game?: number | null;
          computed_at?: string;
          games_sampled?: number;
          generosity_rank?: number | null;
          league_average?: number;
          multiplier?: number;
          points_allowed_per_game?: number;
          position?: string;
          scoring?: string;
          season?: number;
          shrunk_multiplier?: number | null;
          team?: string;
        };
        Relationships: [];
      };
      nfl_game_lines: {
        Row: {
          away_moneyline: number | null;
          away_team: string;
          captured_at: string;
          close_game_total: number | null;
          close_home_spread: number | null;
          espn_event_id: string;
          home_moneyline: number | null;
          home_team: string;
          id: string;
          kickoff_at: string | null;
          metadata: Json | null;
          open_game_total: number | null;
          open_home_spread: number | null;
          over_odds: number | null;
          provider: string | null;
          season: number;
          season_type: string;
          source: string;
          under_odds: number | null;
          week: number;
        };
        ComputedFields: never;
        Insert: {
          away_moneyline?: number | null;
          away_team: string;
          captured_at?: string;
          close_game_total?: number | null;
          close_home_spread?: number | null;
          espn_event_id: string;
          home_moneyline?: number | null;
          home_team: string;
          id?: string;
          kickoff_at?: string | null;
          metadata?: Json | null;
          open_game_total?: number | null;
          open_home_spread?: number | null;
          over_odds?: number | null;
          provider?: string | null;
          season: number;
          season_type?: string;
          source?: string;
          under_odds?: number | null;
          week: number;
        };
        Update: {
          away_moneyline?: number | null;
          away_team?: string;
          captured_at?: string;
          close_game_total?: number | null;
          close_home_spread?: number | null;
          espn_event_id?: string;
          home_moneyline?: number | null;
          home_team?: string;
          id?: string;
          kickoff_at?: string | null;
          metadata?: Json | null;
          open_game_total?: number | null;
          open_home_spread?: number | null;
          over_odds?: number | null;
          provider?: string | null;
          season?: number;
          season_type?: string;
          source?: string;
          under_odds?: number | null;
          week?: number;
        };
        Relationships: [];
      };
      nfl_game_odds: {
        Row: {
          away_implied_total: number | null;
          away_team: string;
          fetched_at: string;
          game_total: number | null;
          home_implied_total: number | null;
          home_spread: number | null;
          home_team: string;
          id: string;
          kickoff_at: string | null;
          metadata: Json | null;
          provider: string | null;
          season: number;
          season_type: string;
          source: string;
          updated_at: string;
          week: number;
        };
        ComputedFields: never;
        Insert: {
          away_implied_total?: number | null;
          away_team: string;
          fetched_at?: string;
          game_total?: number | null;
          home_implied_total?: number | null;
          home_spread?: number | null;
          home_team: string;
          id?: string;
          kickoff_at?: string | null;
          metadata?: Json | null;
          provider?: string | null;
          season: number;
          season_type?: string;
          source?: string;
          updated_at?: string;
          week: number;
        };
        Update: {
          away_implied_total?: number | null;
          away_team?: string;
          fetched_at?: string;
          game_total?: number | null;
          home_implied_total?: number | null;
          home_spread?: number | null;
          home_team?: string;
          id?: string;
          kickoff_at?: string | null;
          metadata?: Json | null;
          provider?: string | null;
          season?: number;
          season_type?: string;
          source?: string;
          updated_at?: string;
          week?: number;
        };
        Relationships: [];
      };
      nfl_game_weather: {
        Row: {
          away_team: string;
          conditions: string | null;
          feels_like_f: number | null;
          fetched_at: string;
          game_key: string;
          home_team: string;
          humidity_pct: number | null;
          id: string;
          is_indoor: boolean;
          kickoff_at: string;
          lead_hours: number;
          metadata: Json | null;
          precip_in: number | null;
          precip_prob_pct: number | null;
          provider: string;
          season: number;
          season_type: string;
          snow_in: number | null;
          stadium_id: string | null;
          temp_f: number | null;
          week: number;
          wind_dir_deg: number | null;
          wind_gust_mph: number | null;
          wind_mph: number | null;
          wind_mph_max_3h: number | null;
        };
        ComputedFields: never;
        Insert: {
          away_team: string;
          conditions?: string | null;
          feels_like_f?: number | null;
          fetched_at?: string;
          game_key: string;
          home_team: string;
          humidity_pct?: number | null;
          id?: string;
          is_indoor?: boolean;
          kickoff_at: string;
          lead_hours: number;
          metadata?: Json | null;
          precip_in?: number | null;
          precip_prob_pct?: number | null;
          provider: string;
          season: number;
          season_type?: string;
          snow_in?: number | null;
          stadium_id?: string | null;
          temp_f?: number | null;
          week: number;
          wind_dir_deg?: number | null;
          wind_gust_mph?: number | null;
          wind_mph?: number | null;
          wind_mph_max_3h?: number | null;
        };
        Update: {
          away_team?: string;
          conditions?: string | null;
          feels_like_f?: number | null;
          fetched_at?: string;
          game_key?: string;
          home_team?: string;
          humidity_pct?: number | null;
          id?: string;
          is_indoor?: boolean;
          kickoff_at?: string;
          lead_hours?: number;
          metadata?: Json | null;
          precip_in?: number | null;
          precip_prob_pct?: number | null;
          provider?: string;
          season?: number;
          season_type?: string;
          snow_in?: number | null;
          stadium_id?: string | null;
          temp_f?: number | null;
          week?: number;
          wind_dir_deg?: number | null;
          wind_gust_mph?: number | null;
          wind_mph?: number | null;
          wind_mph_max_3h?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "nfl_game_weather_stadium_id_fkey";
            columns: ["stadium_id"];
            isOneToOne: false;
            referencedRelation: "nfl_stadiums";
            referencedColumns: ["id"];
          },
        ];
      };
      nfl_stadiums: {
        Row: {
          active_from: number | null;
          active_to: number | null;
          city: string | null;
          country: string;
          created_at: string;
          elevation_m: number | null;
          external_ids: NonNullable<Json>;
          field_heading_deg: number | null;
          home_teams: string[];
          id: string;
          latitude: number;
          longitude: number;
          metadata: Json | null;
          name: string;
          nws_grid_checked_at: string | null;
          nws_grid_x: number | null;
          nws_grid_y: number | null;
          nws_office: string | null;
          region: string | null;
          roof: string;
          time_zone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active_from?: number | null;
          active_to?: number | null;
          city?: string | null;
          country?: string;
          created_at?: string;
          elevation_m?: number | null;
          external_ids?: NonNullable<Json>;
          field_heading_deg?: number | null;
          home_teams?: string[];
          id: string;
          latitude: number;
          longitude: number;
          metadata?: Json | null;
          name: string;
          nws_grid_checked_at?: string | null;
          nws_grid_x?: number | null;
          nws_grid_y?: number | null;
          nws_office?: string | null;
          region?: string | null;
          roof: string;
          time_zone: string;
          updated_at?: string;
        };
        Update: {
          active_from?: number | null;
          active_to?: number | null;
          city?: string | null;
          country?: string;
          created_at?: string;
          elevation_m?: number | null;
          external_ids?: NonNullable<Json>;
          field_heading_deg?: number | null;
          home_teams?: string[];
          id?: string;
          latitude?: number;
          longitude?: number;
          metadata?: Json | null;
          name?: string;
          nws_grid_checked_at?: string | null;
          nws_grid_x?: number | null;
          nws_grid_y?: number | null;
          nws_office?: string | null;
          region?: string | null;
          roof?: string;
          time_zone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      nfl_teams: {
        Row: {
          abbreviation: string;
          chant: string;
          conference: string;
          created_at: string;
          discord_role_ids: string[];
          division: string;
          id: string;
          name: string;
          primary_color: string;
          secondary_color: string;
          tertiary_color: string;
        };
        ComputedFields: never;
        Insert: {
          abbreviation: string;
          chant: string;
          conference: string;
          created_at?: string;
          discord_role_ids?: string[];
          division: string;
          id?: string;
          name: string;
          primary_color: string;
          secondary_color: string;
          tertiary_color: string;
        };
        Update: {
          abbreviation?: string;
          chant?: string;
          conference?: string;
          created_at?: string;
          discord_role_ids?: string[];
          division?: string;
          id?: string;
          name?: string;
          primary_color?: string;
          secondary_color?: string;
          tertiary_color?: string;
        };
        Relationships: [];
      };
      on_the_clock_draft_cache: {
        Row: {
          created_at: string;
          draft_status: string | null;
          draft_type: string | null;
          last_synced_at: string | null;
          league_metadata: NonNullable<Json>;
          league_users: Json | null;
          metadata: NonNullable<Json>;
          pick_count: number;
          rosters: Json | null;
          season: string;
          sleeper_draft_id: string;
          sleeper_league_id: string;
          sync_locked_until: string | null;
          sync_token: string | null;
          traded_picks: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          draft_status?: string | null;
          draft_type?: string | null;
          last_synced_at?: string | null;
          league_metadata?: NonNullable<Json>;
          league_users?: Json | null;
          metadata?: NonNullable<Json>;
          pick_count?: number;
          rosters?: Json | null;
          season: string;
          sleeper_draft_id: string;
          sleeper_league_id: string;
          sync_locked_until?: string | null;
          sync_token?: string | null;
          traded_picks?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          draft_status?: string | null;
          draft_type?: string | null;
          last_synced_at?: string | null;
          league_metadata?: NonNullable<Json>;
          league_users?: Json | null;
          metadata?: NonNullable<Json>;
          pick_count?: number;
          rosters?: Json | null;
          season?: string;
          sleeper_draft_id?: string;
          sleeper_league_id?: string;
          sync_locked_until?: string | null;
          sync_token?: string | null;
          traded_picks?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [];
      };
      on_the_clock_draft_snapshots: {
        Row: {
          adp_format_key: string | null;
          adp_snapshot_date: string | null;
          adp_snapshot_source: string | null;
          awards: NonNullable<Json>;
          board: NonNullable<Json>;
          created_at: string;
          draft: NonNullable<Json>;
          draft_completed_at: string | null;
          draft_status: string;
          draft_type: string | null;
          finalized_at: string;
          format_label: string | null;
          format_slug: string | null;
          grades: NonNullable<Json>;
          league_name: string | null;
          metadata: NonNullable<Json>;
          player_pool: string;
          projection_snapshot_date: string | null;
          pulse: NonNullable<Json>;
          rounds: number | null;
          season: string;
          sleeper_draft_id: string;
          sleeper_league_id: string;
          snapshot_confidence: string;
          snapshot_version: number;
          teams: number | null;
          transactions: NonNullable<Json>;
          updated_at: string;
          value_snapshot_date: string | null;
          value_snapshot_source: string | null;
        };
        ComputedFields: never;
        Insert: {
          adp_format_key?: string | null;
          adp_snapshot_date?: string | null;
          adp_snapshot_source?: string | null;
          awards?: NonNullable<Json>;
          board?: NonNullable<Json>;
          created_at?: string;
          draft?: NonNullable<Json>;
          draft_completed_at?: string | null;
          draft_status?: string;
          draft_type?: string | null;
          finalized_at?: string;
          format_label?: string | null;
          format_slug?: string | null;
          grades?: NonNullable<Json>;
          league_name?: string | null;
          metadata?: NonNullable<Json>;
          player_pool?: string;
          projection_snapshot_date?: string | null;
          pulse?: NonNullable<Json>;
          rounds?: number | null;
          season: string;
          sleeper_draft_id: string;
          sleeper_league_id: string;
          snapshot_confidence?: string;
          snapshot_version?: number;
          teams?: number | null;
          transactions?: NonNullable<Json>;
          updated_at?: string;
          value_snapshot_date?: string | null;
          value_snapshot_source?: string | null;
        };
        Update: {
          adp_format_key?: string | null;
          adp_snapshot_date?: string | null;
          adp_snapshot_source?: string | null;
          awards?: NonNullable<Json>;
          board?: NonNullable<Json>;
          created_at?: string;
          draft?: NonNullable<Json>;
          draft_completed_at?: string | null;
          draft_status?: string;
          draft_type?: string | null;
          finalized_at?: string;
          format_label?: string | null;
          format_slug?: string | null;
          grades?: NonNullable<Json>;
          league_name?: string | null;
          metadata?: NonNullable<Json>;
          player_pool?: string;
          projection_snapshot_date?: string | null;
          pulse?: NonNullable<Json>;
          rounds?: number | null;
          season?: string;
          sleeper_draft_id?: string;
          sleeper_league_id?: string;
          snapshot_confidence?: string;
          snapshot_version?: number;
          teams?: number | null;
          transactions?: NonNullable<Json>;
          updated_at?: string;
          value_snapshot_date?: string | null;
          value_snapshot_source?: string | null;
        };
        Relationships: [];
      };
      on_the_clock_ip_budget: {
        Row: {
          ip_key: string;
          request_count: number;
          updated_at: string;
          window_started_at: string;
        };
        ComputedFields: never;
        Insert: {
          ip_key: string;
          request_count?: number;
          updated_at?: string;
          window_started_at?: string;
        };
        Update: {
          ip_key?: string;
          request_count?: number;
          updated_at?: string;
          window_started_at?: string;
        };
        Relationships: [];
      };
      on_the_clock_lookup_attempts: {
        Row: {
          key: string;
          last_attempt_at: string;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          last_attempt_at?: string;
        };
        Update: {
          key?: string;
          last_attempt_at?: string;
        };
        Relationships: [];
      };
      on_the_clock_pick_cache: {
        Row: {
          created_at: string;
          draft_slot: number | null;
          is_keeper: boolean;
          metadata: Json | null;
          pick_no: number;
          picked_by: string | null;
          player_id: string | null;
          roster_id: number | null;
          round: number | null;
          sleeper_draft_id: string;
          sleeper_player_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          draft_slot?: number | null;
          is_keeper?: boolean;
          metadata?: Json | null;
          pick_no: number;
          picked_by?: string | null;
          player_id?: string | null;
          roster_id?: number | null;
          round?: number | null;
          sleeper_draft_id: string;
          sleeper_player_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          draft_slot?: number | null;
          is_keeper?: boolean;
          metadata?: Json | null;
          pick_no?: number;
          picked_by?: string | null;
          player_id?: string | null;
          roster_id?: number | null;
          round?: number | null;
          sleeper_draft_id?: string;
          sleeper_player_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "on_the_clock_pick_cache_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "on_the_clock_pick_cache_sleeper_draft_id_fkey";
            columns: ["sleeper_draft_id"];
            isOneToOne: false;
            referencedRelation: "on_the_clock_draft_cache";
            referencedColumns: ["sleeper_draft_id"];
          },
        ];
      };
      on_the_clock_pick_snapshots: {
        Row: {
          beacon_rank: number | null;
          beacon_value: number | null;
          created_at: string;
          draft_slot: number | null;
          is_keeper: boolean;
          metadata: NonNullable<Json>;
          pick_no: number;
          pick_value_delta: number | null;
          picked_by: string | null;
          player_id: string | null;
          player_name: string | null;
          position: string | null;
          roster_id: number | null;
          round: number | null;
          sleeper_adp: number | null;
          sleeper_draft_id: string;
          sleeper_player_id: string | null;
          team: string | null;
          updated_at: string;
          value_verdict: string | null;
        };
        ComputedFields: never;
        Insert: {
          beacon_rank?: number | null;
          beacon_value?: number | null;
          created_at?: string;
          draft_slot?: number | null;
          is_keeper?: boolean;
          metadata?: NonNullable<Json>;
          pick_no: number;
          pick_value_delta?: number | null;
          picked_by?: string | null;
          player_id?: string | null;
          player_name?: string | null;
          position?: string | null;
          roster_id?: number | null;
          round?: number | null;
          sleeper_adp?: number | null;
          sleeper_draft_id: string;
          sleeper_player_id?: string | null;
          team?: string | null;
          updated_at?: string;
          value_verdict?: string | null;
        };
        Update: {
          beacon_rank?: number | null;
          beacon_value?: number | null;
          created_at?: string;
          draft_slot?: number | null;
          is_keeper?: boolean;
          metadata?: NonNullable<Json>;
          pick_no?: number;
          pick_value_delta?: number | null;
          picked_by?: string | null;
          player_id?: string | null;
          player_name?: string | null;
          position?: string | null;
          roster_id?: number | null;
          round?: number | null;
          sleeper_adp?: number | null;
          sleeper_draft_id?: string;
          sleeper_player_id?: string | null;
          team?: string | null;
          updated_at?: string;
          value_verdict?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "on_the_clock_pick_snapshots_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "on_the_clock_pick_snapshots_sleeper_draft_id_fkey";
            columns: ["sleeper_draft_id"];
            isOneToOne: false;
            referencedRelation: "on_the_clock_draft_snapshots";
            referencedColumns: ["sleeper_draft_id"];
          },
        ];
      };
      on_the_clock_projection_cache: {
        Row: {
          computed_at: string;
          data_version: string | null;
          from_week: number;
          payload: NonNullable<Json>;
          player_count: number;
          scoring_signature: string;
          season: number;
        };
        ComputedFields: never;
        Insert: {
          computed_at?: string;
          data_version?: string | null;
          from_week: number;
          payload?: NonNullable<Json>;
          player_count?: number;
          scoring_signature: string;
          season: number;
        };
        Update: {
          computed_at?: string;
          data_version?: string | null;
          from_week?: number;
          payload?: NonNullable<Json>;
          player_count?: number;
          scoring_signature?: string;
          season?: number;
        };
        Relationships: [];
      };
      on_the_clock_pulse_cache: {
        Row: {
          computed_at: string;
          model_version: string;
          payload: NonNullable<Json>;
          sleeper_draft_id: string;
          through_pick_no: number;
        };
        ComputedFields: never;
        Insert: {
          computed_at?: string;
          model_version: string;
          payload?: NonNullable<Json>;
          sleeper_draft_id: string;
          through_pick_no?: number;
        };
        Update: {
          computed_at?: string;
          model_version?: string;
          payload?: NonNullable<Json>;
          sleeper_draft_id?: string;
          through_pick_no?: number;
        };
        Relationships: [];
      };
      on_the_clock_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      order_admin_snapshots: {
        Row: {
          blueprint_view: Json | null;
          created_at: string;
          game_plan_choices: Json | null;
          order_id: string;
        };
        ComputedFields: never;
        Insert: {
          blueprint_view?: Json | null;
          created_at?: string;
          game_plan_choices?: Json | null;
          order_id: string;
        };
        Update: {
          blueprint_view?: Json | null;
          created_at?: string;
          game_plan_choices?: Json | null;
          order_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_admin_snapshots_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      order_deliverables: {
        Row: {
          body: string | null;
          created_at: string;
          file_name: string | null;
          file_size: number | null;
          id: string;
          kind: string;
          mime_type: string | null;
          order_id: string;
          published_at: string | null;
          sort_order: number;
          status: string;
          storage_path: string | null;
          title: string;
          updated_at: string;
          upload_state: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          file_name?: string | null;
          file_size?: number | null;
          id?: string;
          kind: string;
          mime_type?: string | null;
          order_id: string;
          published_at?: string | null;
          sort_order?: number;
          status?: string;
          storage_path?: string | null;
          title: string;
          updated_at?: string;
          upload_state?: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          file_name?: string | null;
          file_size?: number | null;
          id?: string;
          kind?: string;
          mime_type?: string | null;
          order_id?: string;
          published_at?: string | null;
          sort_order?: number;
          status?: string;
          storage_path?: string | null;
          title?: string;
          updated_at?: string;
          upload_state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_deliverables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      order_events: {
        Row: {
          actor: string;
          actor_user_id: string | null;
          body: string | null;
          created_at: string;
          data: Json | null;
          id: string;
          kind: string;
          order_id: string;
          title: string;
          visible_to_customer: boolean;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          actor_user_id?: string | null;
          body?: string | null;
          created_at?: string;
          data?: Json | null;
          id?: string;
          kind: string;
          order_id: string;
          title: string;
          visible_to_customer?: boolean;
        };
        Update: {
          actor?: string;
          actor_user_id?: string | null;
          body?: string | null;
          created_at?: string;
          data?: Json | null;
          id?: string;
          kind?: string;
          order_id?: string;
          title?: string;
          visible_to_customer?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      order_messages: {
        Row: {
          body_text: string;
          created_at: string;
          direction: string;
          error: string | null;
          id: string;
          order_id: string;
          resend_message_id: string | null;
          sent_by: string | null;
          status: string;
          subject: string;
        };
        ComputedFields: never;
        Insert: {
          body_text: string;
          created_at?: string;
          direction?: string;
          error?: string | null;
          id?: string;
          order_id: string;
          resend_message_id?: string | null;
          sent_by?: string | null;
          status: string;
          subject: string;
        };
        Update: {
          body_text?: string;
          created_at?: string;
          direction?: string;
          error?: string | null;
          id?: string;
          order_id?: string;
          resend_message_id?: string | null;
          sent_by?: string | null;
          status?: string;
          subject?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_messages_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          amount_cents: number;
          cancelled_at: string | null;
          context: NonNullable<Json>;
          coupon_code: string | null;
          coupon_id: string | null;
          created_at: string;
          currency: string;
          customer_reported_paid_at: string | null;
          delivered_at: string | null;
          discount_cents: number;
          dispute_id: string | null;
          dispute_status: string | null;
          disputed_at: string | null;
          due_at: string | null;
          duplicate_payment_intent_id: string | null;
          duplicate_resolved_at: string | null;
          expires_at: string | null;
          external_payment_reference: string | null;
          fulfillment_status: string;
          id: string;
          intake: NonNullable<Json>;
          list_price_cents: number;
          livemode: boolean | null;
          metadata: Json | null;
          mismatch_amount_cents: number | null;
          order_number: string;
          origin: string;
          paid_at: string | null;
          paid_via: string | null;
          payment_method: string;
          payment_status: string;
          product_id: string;
          product_snapshot: NonNullable<Json>;
          receipt_email_attempts: number;
          receipt_email_error: string | null;
          receipt_email_sent_at: string | null;
          receipt_email_status: string | null;
          refund_note: string | null;
          refunded_at: string | null;
          refunded_cents: number;
          reminder_sent_at: string | null;
          started_at: string | null;
          stripe_invoice_id: string | null;
          stripe_payment_intent_id: string | null;
          stripe_session_attempts: number;
          stripe_session_expires_at: string | null;
          stripe_session_id: string | null;
          subscription_id: string | null;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          cancelled_at?: string | null;
          context?: NonNullable<Json>;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          currency?: string;
          customer_reported_paid_at?: string | null;
          delivered_at?: string | null;
          discount_cents?: number;
          dispute_id?: string | null;
          dispute_status?: string | null;
          disputed_at?: string | null;
          due_at?: string | null;
          duplicate_payment_intent_id?: string | null;
          duplicate_resolved_at?: string | null;
          expires_at?: string | null;
          external_payment_reference?: string | null;
          fulfillment_status?: string;
          id?: string;
          intake?: NonNullable<Json>;
          list_price_cents: number;
          livemode?: boolean | null;
          metadata?: Json | null;
          mismatch_amount_cents?: number | null;
          order_number?: string;
          origin?: string;
          paid_at?: string | null;
          paid_via?: string | null;
          payment_method: string;
          payment_status?: string;
          product_id: string;
          product_snapshot: NonNullable<Json>;
          receipt_email_attempts?: number;
          receipt_email_error?: string | null;
          receipt_email_sent_at?: string | null;
          receipt_email_status?: string | null;
          refund_note?: string | null;
          refunded_at?: string | null;
          refunded_cents?: number;
          reminder_sent_at?: string | null;
          started_at?: string | null;
          stripe_invoice_id?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_session_attempts?: number;
          stripe_session_expires_at?: string | null;
          stripe_session_id?: string | null;
          subscription_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          amount_cents?: number;
          cancelled_at?: string | null;
          context?: NonNullable<Json>;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          currency?: string;
          customer_reported_paid_at?: string | null;
          delivered_at?: string | null;
          discount_cents?: number;
          dispute_id?: string | null;
          dispute_status?: string | null;
          disputed_at?: string | null;
          due_at?: string | null;
          duplicate_payment_intent_id?: string | null;
          duplicate_resolved_at?: string | null;
          expires_at?: string | null;
          external_payment_reference?: string | null;
          fulfillment_status?: string;
          id?: string;
          intake?: NonNullable<Json>;
          list_price_cents?: number;
          livemode?: boolean | null;
          metadata?: Json | null;
          mismatch_amount_cents?: number | null;
          order_number?: string;
          origin?: string;
          paid_at?: string | null;
          paid_via?: string | null;
          payment_method?: string;
          payment_status?: string;
          product_id?: string;
          product_snapshot?: NonNullable<Json>;
          receipt_email_attempts?: number;
          receipt_email_error?: string | null;
          receipt_email_sent_at?: string | null;
          receipt_email_status?: string | null;
          refund_note?: string | null;
          refunded_at?: string | null;
          refunded_cents?: number;
          reminder_sent_at?: string | null;
          started_at?: string | null;
          stripe_invoice_id?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_session_attempts?: number;
          stripe_session_expires_at?: string | null;
          stripe_session_id?: string | null;
          subscription_id?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "orders_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "membership_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_webhook_events: {
        Row: {
          completed_at: string | null;
          endpoint: string;
          event_id: string;
          event_type: string;
          livemode: boolean | null;
          order_id: string | null;
          outcome: string | null;
          provider: string;
          received_at: string;
        };
        ComputedFields: never;
        Insert: {
          completed_at?: string | null;
          endpoint: string;
          event_id: string;
          event_type: string;
          livemode?: boolean | null;
          order_id?: string | null;
          outcome?: string | null;
          provider: string;
          received_at?: string;
        };
        Update: {
          completed_at?: string | null;
          endpoint?: string;
          event_id?: string;
          event_type?: string;
          livemode?: boolean | null;
          order_id?: string | null;
          outcome?: string | null;
          provider?: string;
          received_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_webhook_events_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      player_idp_seasons: {
        Row: {
          avg_def_snap_pct: number | null;
          bonus_sack_2p: number | null;
          bonus_tkl_10p: number | null;
          computed_at: string;
          def_snp: number | null;
          eligible_positions: string[];
          games: number;
          games_20_snaps: number;
          idp_blk_kick: number | null;
          idp_def_td: number | null;
          idp_ff: number | null;
          idp_fum_rec: number | null;
          idp_fum_ret_yd: number | null;
          idp_int: number | null;
          idp_int_ret_yd: number | null;
          idp_pass_def: number | null;
          idp_pass_def_3p: number | null;
          idp_qb_hit: number | null;
          idp_sack: number | null;
          idp_sack_yd: number | null;
          idp_safe: number | null;
          idp_tkl: number | null;
          idp_tkl_ast: number | null;
          idp_tkl_loss: number | null;
          idp_tkl_solo: number | null;
          player_id: string;
          position: string;
          season: number;
          season_type: string;
          tm_def_snp: number | null;
        };
        ComputedFields: never;
        Insert: {
          avg_def_snap_pct?: number | null;
          bonus_sack_2p?: number | null;
          bonus_tkl_10p?: number | null;
          computed_at?: string;
          def_snp?: number | null;
          eligible_positions?: string[];
          games?: number;
          games_20_snaps?: number;
          idp_blk_kick?: number | null;
          idp_def_td?: number | null;
          idp_ff?: number | null;
          idp_fum_rec?: number | null;
          idp_fum_ret_yd?: number | null;
          idp_int?: number | null;
          idp_int_ret_yd?: number | null;
          idp_pass_def?: number | null;
          idp_pass_def_3p?: number | null;
          idp_qb_hit?: number | null;
          idp_sack?: number | null;
          idp_sack_yd?: number | null;
          idp_safe?: number | null;
          idp_tkl?: number | null;
          idp_tkl_ast?: number | null;
          idp_tkl_loss?: number | null;
          idp_tkl_solo?: number | null;
          player_id: string;
          position: string;
          season: number;
          season_type: string;
          tm_def_snp?: number | null;
        };
        Update: {
          avg_def_snap_pct?: number | null;
          bonus_sack_2p?: number | null;
          bonus_tkl_10p?: number | null;
          computed_at?: string;
          def_snp?: number | null;
          eligible_positions?: string[];
          games?: number;
          games_20_snaps?: number;
          idp_blk_kick?: number | null;
          idp_def_td?: number | null;
          idp_ff?: number | null;
          idp_fum_rec?: number | null;
          idp_fum_ret_yd?: number | null;
          idp_int?: number | null;
          idp_int_ret_yd?: number | null;
          idp_pass_def?: number | null;
          idp_pass_def_3p?: number | null;
          idp_qb_hit?: number | null;
          idp_sack?: number | null;
          idp_sack_yd?: number | null;
          idp_safe?: number | null;
          idp_tkl?: number | null;
          idp_tkl_ast?: number | null;
          idp_tkl_loss?: number | null;
          idp_tkl_solo?: number | null;
          player_id?: string;
          position?: string;
          season?: number;
          season_type?: string;
          tm_def_snp?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "player_idp_seasons_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_injury_history: {
        Row: {
          computed_at: string;
          games_missed: number;
          player_id: string;
          season: number;
          weeks_with_data: number;
        };
        ComputedFields: never;
        Insert: {
          computed_at?: string;
          games_missed: number;
          player_id: string;
          season: number;
          weeks_with_data: number;
        };
        Update: {
          computed_at?: string;
          games_missed?: number;
          player_id?: string;
          season?: number;
          weeks_with_data?: number;
        };
        Relationships: [
          {
            foreignKeyName: "player_injury_history_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_injury_levels: {
        Row: {
          computed_at: string;
          counted_seasons: number[];
          games_missed_total: number;
          history_level: number | null;
          limited_history: boolean;
          player_id: string;
          seasons_missed: number;
          seasons_with_data: number;
        };
        ComputedFields: never;
        Insert: {
          computed_at?: string;
          counted_seasons: number[];
          games_missed_total: number;
          history_level?: number | null;
          limited_history: boolean;
          player_id: string;
          seasons_missed: number;
          seasons_with_data: number;
        };
        Update: {
          computed_at?: string;
          counted_seasons?: number[];
          games_missed_total?: number;
          history_level?: number | null;
          limited_history?: boolean;
          player_id?: string;
          seasons_missed?: number;
          seasons_with_data?: number;
        };
        Relationships: [
          {
            foreignKeyName: "player_injury_levels_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: true;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_injury_reports: {
        Row: {
          metadata: NonNullable<Json>;
          missed_through_injury: boolean;
          player_id: string;
          report_status: string | null;
          roster_status: string | null;
          season: number;
          source: string;
          synced_at: string;
          week: number;
        };
        ComputedFields: never;
        Insert: {
          metadata: NonNullable<Json>;
          missed_through_injury: boolean;
          player_id: string;
          report_status?: string | null;
          roster_status?: string | null;
          season: number;
          source: string;
          synced_at?: string;
          week: number;
        };
        Update: {
          metadata?: NonNullable<Json>;
          missed_through_injury?: boolean;
          player_id?: string;
          report_status?: string | null;
          roster_status?: string | null;
          season?: number;
          source?: string;
          synced_at?: string;
          week?: number;
        };
        Relationships: [
          {
            foreignKeyName: "player_injury_reports_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_market_latest: {
        Row: {
          adp: NonNullable<Json>;
          player_id: string | null;
          projected_pts_half_ppr: number | null;
          projected_pts_ppr: number | null;
          projected_pts_std: number | null;
          season: number;
          season_type: string;
          sleeper_player_id: string;
          snapshot_date: string;
          source: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          adp?: NonNullable<Json>;
          player_id?: string | null;
          projected_pts_half_ppr?: number | null;
          projected_pts_ppr?: number | null;
          projected_pts_std?: number | null;
          season: number;
          season_type: string;
          sleeper_player_id: string;
          snapshot_date: string;
          source: string;
          updated_at?: string;
        };
        Update: {
          adp?: NonNullable<Json>;
          player_id?: string | null;
          projected_pts_half_ppr?: number | null;
          projected_pts_ppr?: number | null;
          projected_pts_std?: number | null;
          season?: number;
          season_type?: string;
          sleeper_player_id?: string;
          snapshot_date?: string;
          source?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "player_market_latest_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_market_snapshots: {
        Row: {
          adp: NonNullable<Json>;
          created_at: string;
          id: string;
          metadata: NonNullable<Json>;
          player_id: string | null;
          projected_pts_half_ppr: number | null;
          projected_pts_ppr: number | null;
          projected_pts_std: number | null;
          season: number;
          season_type: string;
          sleeper_player_id: string;
          snapshot_date: string;
          source: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          adp?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          player_id?: string | null;
          projected_pts_half_ppr?: number | null;
          projected_pts_ppr?: number | null;
          projected_pts_std?: number | null;
          season: number;
          season_type?: string;
          sleeper_player_id: string;
          snapshot_date: string;
          source?: string;
          updated_at?: string;
        };
        Update: {
          adp?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          player_id?: string | null;
          projected_pts_half_ppr?: number | null;
          projected_pts_ppr?: number | null;
          projected_pts_std?: number | null;
          season?: number;
          season_type?: string;
          sleeper_player_id?: string;
          snapshot_date?: string;
          source?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "player_market_snapshots_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_positional_finishes: {
        Row: {
          computed_at: string;
          finish: number;
          player_id: string;
          players_ranked: number;
          position: string;
          scoring: string;
          season: number;
          total_points: number;
        };
        ComputedFields: never;
        Insert: {
          computed_at?: string;
          finish: number;
          player_id: string;
          players_ranked: number;
          position: string;
          scoring: string;
          season: number;
          total_points: number;
        };
        Update: {
          computed_at?: string;
          finish?: number;
          player_id?: string;
          players_ranked?: number;
          position?: string;
          scoring?: string;
          season?: number;
          total_points?: number;
        };
        Relationships: [
          {
            foreignKeyName: "player_positional_finishes_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_projection_accuracy: {
        Row: {
          availability_rate: number | null;
          beat_rate: number | null;
          computed_at: string;
          id: string;
          mean_diff: number | null;
          mean_ratio: number | null;
          player_id: string;
          position: string | null;
          ratio_stdev: number | null;
          sample_weight: number | null;
          scoring: string;
          season: number | null;
          shown_availability_rate: number | null;
          shrunk_multiplier: number | null;
          source: string;
          weeks_beat: number;
          weeks_played: number;
          weeks_projected: number;
          weeks_ruled_out: number | null;
        };
        ComputedFields: never;
        Insert: {
          availability_rate?: number | null;
          beat_rate?: number | null;
          computed_at?: string;
          id?: string;
          mean_diff?: number | null;
          mean_ratio?: number | null;
          player_id: string;
          position?: string | null;
          ratio_stdev?: number | null;
          sample_weight?: number | null;
          scoring: string;
          season?: number | null;
          shown_availability_rate?: number | null;
          shrunk_multiplier?: number | null;
          source?: string;
          weeks_beat?: number;
          weeks_played?: number;
          weeks_projected?: number;
          weeks_ruled_out?: number | null;
        };
        Update: {
          availability_rate?: number | null;
          beat_rate?: number | null;
          computed_at?: string;
          id?: string;
          mean_diff?: number | null;
          mean_ratio?: number | null;
          player_id?: string;
          position?: string | null;
          ratio_stdev?: number | null;
          sample_weight?: number | null;
          scoring?: string;
          season?: number | null;
          shown_availability_rate?: number | null;
          shrunk_multiplier?: number | null;
          source?: string;
          weeks_beat?: number;
          weeks_played?: number;
          weeks_projected?: number;
          weeks_ruled_out?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "player_projection_accuracy_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_roster_exposure: {
        Row: {
          computed_at: string;
          roster_rate: number;
          rostered_count: number;
          sleeper_player_id: string;
          total_rosters: number;
        };
        ComputedFields: never;
        Insert: {
          computed_at?: string;
          roster_rate: number;
          rostered_count: number;
          sleeper_player_id: string;
          total_rosters: number;
        };
        Update: {
          computed_at?: string;
          roster_rate?: number;
          rostered_count?: number;
          sleeper_player_id?: string;
          total_rosters?: number;
        };
        Relationships: [];
      };
      player_roster_rates: {
        Row: {
          computed_at: string;
          dynasty_rostered: number;
          dynasty_total: number;
          leagues_rostered: number;
          leagues_total: number;
          player_id: string | null;
          redraft_rostered: number;
          redraft_total: number;
          season: number;
          sleeper_player_id: string;
          window_days: number | null;
        };
        ComputedFields: never;
        Insert: {
          computed_at?: string;
          dynasty_rostered?: number;
          dynasty_total?: number;
          leagues_rostered?: number;
          leagues_total?: number;
          player_id?: string | null;
          redraft_rostered?: number;
          redraft_total?: number;
          season: number;
          sleeper_player_id: string;
          window_days?: number | null;
        };
        Update: {
          computed_at?: string;
          dynasty_rostered?: number;
          dynasty_total?: number;
          leagues_rostered?: number;
          leagues_total?: number;
          player_id?: string | null;
          redraft_rostered?: number;
          redraft_total?: number;
          season?: number;
          sleeper_player_id?: string;
          window_days?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "player_roster_rates_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_stats: {
        Row: {
          blk_kick: number;
          bonus_pass_cmp_25: number;
          bonus_pass_yd_300: number;
          bonus_pass_yd_400: number;
          bonus_rec_te: number;
          bonus_rec_wr: number;
          bonus_rec_yd_100: number;
          bonus_rec_yd_200: number;
          bonus_rush_yd_100: number;
          bonus_rush_yd_200: number;
          bonus_sack_2p: number | null;
          bonus_tkl_10p: number | null;
          def_snap_pct: number | null;
          def_snp: number | null;
          def_td: number;
          ff: number;
          fga: number;
          fgm: number;
          fgm_0_19: number;
          fgm_20_29: number;
          fgm_30_39: number;
          fgm_40_49: number;
          fgm_50p: number;
          fgmiss: number;
          fum: number;
          fum_lost: number;
          fum_rec: number;
          fum_rec_td: number;
          game_id: string | null;
          gp: number;
          gs: number;
          id: string;
          idp_blk_kick: number | null;
          idp_def_td: number | null;
          idp_ff: number | null;
          idp_fum_rec: number | null;
          idp_fum_ret_yd: number | null;
          idp_int: number | null;
          idp_int_ret_yd: number | null;
          idp_pass_def: number | null;
          idp_pass_def_3p: number | null;
          idp_qb_hit: number | null;
          idp_sack: number | null;
          idp_sack_yd: number | null;
          idp_safe: number | null;
          idp_tkl: number | null;
          idp_tkl_ast: number | null;
          idp_tkl_loss: number | null;
          idp_tkl_solo: number | null;
          ingested_at: string;
          interceptions: number;
          metadata: Json | null;
          off_snp: number | null;
          opponent: string | null;
          pass_2pt: number;
          pass_air_yd: number;
          pass_att: number;
          pass_cmp: number;
          pass_cmp_40p: number;
          pass_fd: number;
          pass_inc: number;
          pass_int: number;
          pass_int_td: number;
          pass_lng: number;
          pass_rz_att: number;
          pass_sack: number;
          pass_td: number;
          pass_td_40p: number;
          pass_td_lng: number;
          pass_yd: number;
          player_id: string;
          pts_allow: number | null;
          pts_allow_0: number;
          pts_allow_1_6: number;
          pts_allow_14_20: number;
          pts_allow_21_27: number;
          pts_allow_28_34: number;
          pts_allow_35p: number;
          pts_allow_7_13: number;
          pts_half_ppr: number | null;
          pts_ppr: number | null;
          pts_std: number | null;
          rec: number;
          rec_0_4: number;
          rec_10_19: number;
          rec_20_29: number;
          rec_2pt: number;
          rec_30_39: number;
          rec_40p: number;
          rec_5_9: number;
          rec_air_yd: number | null;
          rec_drop: number;
          rec_fd: number;
          rec_lng: number;
          rec_td: number;
          rec_td_40p: number;
          rec_td_lng: number;
          rec_tgt: number | null;
          rec_yar: number;
          rec_yd: number;
          rush_2pt: number;
          rush_att: number;
          rush_btkl: number;
          rush_fd: number;
          rush_lng: number;
          rush_rz_att: number;
          rush_td: number;
          rush_td_lng: number;
          rush_yac: number;
          rush_yd: number;
          sack: number;
          safety: number;
          season: number;
          season_type: string;
          snap_pct: number | null;
          target_share: number | null;
          tm_def_snp: number | null;
          tm_off_snp: number | null;
          updated_at: string;
          week: number;
          xpa: number;
          xpm: number;
          xpmiss: number;
          yds_allow: number | null;
        };
        ComputedFields: never;
        Insert: {
          blk_kick?: number;
          bonus_pass_cmp_25?: number;
          bonus_pass_yd_300?: number;
          bonus_pass_yd_400?: number;
          bonus_rec_te?: number;
          bonus_rec_wr?: number;
          bonus_rec_yd_100?: number;
          bonus_rec_yd_200?: number;
          bonus_rush_yd_100?: number;
          bonus_rush_yd_200?: number;
          bonus_sack_2p?: number | null;
          bonus_tkl_10p?: number | null;
          def_snap_pct?: number | null;
          def_snp?: number | null;
          def_td?: number;
          ff?: number;
          fga?: number;
          fgm?: number;
          fgm_0_19?: number;
          fgm_20_29?: number;
          fgm_30_39?: number;
          fgm_40_49?: number;
          fgm_50p?: number;
          fgmiss?: number;
          fum?: number;
          fum_lost?: number;
          fum_rec?: number;
          fum_rec_td?: number;
          game_id?: string | null;
          gp?: number;
          gs?: number;
          id?: string;
          idp_blk_kick?: number | null;
          idp_def_td?: number | null;
          idp_ff?: number | null;
          idp_fum_rec?: number | null;
          idp_fum_ret_yd?: number | null;
          idp_int?: number | null;
          idp_int_ret_yd?: number | null;
          idp_pass_def?: number | null;
          idp_pass_def_3p?: number | null;
          idp_qb_hit?: number | null;
          idp_sack?: number | null;
          idp_sack_yd?: number | null;
          idp_safe?: number | null;
          idp_tkl?: number | null;
          idp_tkl_ast?: number | null;
          idp_tkl_loss?: number | null;
          idp_tkl_solo?: number | null;
          ingested_at?: string;
          interceptions?: number;
          metadata?: Json | null;
          off_snp?: number | null;
          opponent?: string | null;
          pass_2pt?: number;
          pass_air_yd?: number;
          pass_att?: number;
          pass_cmp?: number;
          pass_cmp_40p?: number;
          pass_fd?: number;
          pass_inc?: number;
          pass_int?: number;
          pass_int_td?: number;
          pass_lng?: number;
          pass_rz_att?: number;
          pass_sack?: number;
          pass_td?: number;
          pass_td_40p?: number;
          pass_td_lng?: number;
          pass_yd?: number;
          player_id: string;
          pts_allow?: number | null;
          pts_allow_0?: number;
          pts_allow_1_6?: number;
          pts_allow_14_20?: number;
          pts_allow_21_27?: number;
          pts_allow_28_34?: number;
          pts_allow_35p?: number;
          pts_allow_7_13?: number;
          pts_half_ppr?: number | null;
          pts_ppr?: number | null;
          pts_std?: number | null;
          rec?: number;
          rec_0_4?: number;
          rec_10_19?: number;
          rec_20_29?: number;
          rec_2pt?: number;
          rec_30_39?: number;
          rec_40p?: number;
          rec_5_9?: number;
          rec_air_yd?: number | null;
          rec_drop?: number;
          rec_fd?: number;
          rec_lng?: number;
          rec_td?: number;
          rec_td_40p?: number;
          rec_td_lng?: number;
          rec_tgt?: number | null;
          rec_yar?: number;
          rec_yd?: number;
          rush_2pt?: number;
          rush_att?: number;
          rush_btkl?: number;
          rush_fd?: number;
          rush_lng?: number;
          rush_rz_att?: number;
          rush_td?: number;
          rush_td_lng?: number;
          rush_yac?: number;
          rush_yd?: number;
          sack?: number;
          safety?: number;
          season: number;
          season_type?: string;
          snap_pct?: number | null;
          target_share?: number | null;
          tm_def_snp?: number | null;
          tm_off_snp?: number | null;
          updated_at?: string;
          week: number;
          xpa?: number;
          xpm?: number;
          xpmiss?: number;
          yds_allow?: number | null;
        };
        Update: {
          blk_kick?: number;
          bonus_pass_cmp_25?: number;
          bonus_pass_yd_300?: number;
          bonus_pass_yd_400?: number;
          bonus_rec_te?: number;
          bonus_rec_wr?: number;
          bonus_rec_yd_100?: number;
          bonus_rec_yd_200?: number;
          bonus_rush_yd_100?: number;
          bonus_rush_yd_200?: number;
          bonus_sack_2p?: number | null;
          bonus_tkl_10p?: number | null;
          def_snap_pct?: number | null;
          def_snp?: number | null;
          def_td?: number;
          ff?: number;
          fga?: number;
          fgm?: number;
          fgm_0_19?: number;
          fgm_20_29?: number;
          fgm_30_39?: number;
          fgm_40_49?: number;
          fgm_50p?: number;
          fgmiss?: number;
          fum?: number;
          fum_lost?: number;
          fum_rec?: number;
          fum_rec_td?: number;
          game_id?: string | null;
          gp?: number;
          gs?: number;
          id?: string;
          idp_blk_kick?: number | null;
          idp_def_td?: number | null;
          idp_ff?: number | null;
          idp_fum_rec?: number | null;
          idp_fum_ret_yd?: number | null;
          idp_int?: number | null;
          idp_int_ret_yd?: number | null;
          idp_pass_def?: number | null;
          idp_pass_def_3p?: number | null;
          idp_qb_hit?: number | null;
          idp_sack?: number | null;
          idp_sack_yd?: number | null;
          idp_safe?: number | null;
          idp_tkl?: number | null;
          idp_tkl_ast?: number | null;
          idp_tkl_loss?: number | null;
          idp_tkl_solo?: number | null;
          ingested_at?: string;
          interceptions?: number;
          metadata?: Json | null;
          off_snp?: number | null;
          opponent?: string | null;
          pass_2pt?: number;
          pass_air_yd?: number;
          pass_att?: number;
          pass_cmp?: number;
          pass_cmp_40p?: number;
          pass_fd?: number;
          pass_inc?: number;
          pass_int?: number;
          pass_int_td?: number;
          pass_lng?: number;
          pass_rz_att?: number;
          pass_sack?: number;
          pass_td?: number;
          pass_td_40p?: number;
          pass_td_lng?: number;
          pass_yd?: number;
          player_id?: string;
          pts_allow?: number | null;
          pts_allow_0?: number;
          pts_allow_1_6?: number;
          pts_allow_14_20?: number;
          pts_allow_21_27?: number;
          pts_allow_28_34?: number;
          pts_allow_35p?: number;
          pts_allow_7_13?: number;
          pts_half_ppr?: number | null;
          pts_ppr?: number | null;
          pts_std?: number | null;
          rec?: number;
          rec_0_4?: number;
          rec_10_19?: number;
          rec_20_29?: number;
          rec_2pt?: number;
          rec_30_39?: number;
          rec_40p?: number;
          rec_5_9?: number;
          rec_air_yd?: number | null;
          rec_drop?: number;
          rec_fd?: number;
          rec_lng?: number;
          rec_td?: number;
          rec_td_40p?: number;
          rec_td_lng?: number;
          rec_tgt?: number | null;
          rec_yar?: number;
          rec_yd?: number;
          rush_2pt?: number;
          rush_att?: number;
          rush_btkl?: number;
          rush_fd?: number;
          rush_lng?: number;
          rush_rz_att?: number;
          rush_td?: number;
          rush_td_lng?: number;
          rush_yac?: number;
          rush_yd?: number;
          sack?: number;
          safety?: number;
          season?: number;
          season_type?: string;
          snap_pct?: number | null;
          target_share?: number | null;
          tm_def_snp?: number | null;
          tm_off_snp?: number | null;
          updated_at?: string;
          week?: number;
          xpa?: number;
          xpm?: number;
          xpmiss?: number;
          yds_allow?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "player_stats_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_value_history: {
        Row: {
          captured_at: string;
          format_config_id: string;
          formula_offset: number;
          id: string;
          metadata: Json | null;
          player_id: string;
          source: string;
          value: number;
        };
        ComputedFields: never;
        Insert: {
          captured_at?: string;
          format_config_id: string;
          formula_offset?: number;
          id?: string;
          metadata?: Json | null;
          player_id: string;
          source: string;
          value: number;
        };
        Update: {
          captured_at?: string;
          format_config_id?: string;
          formula_offset?: number;
          id?: string;
          metadata?: Json | null;
          player_id?: string;
          source?: string;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "player_value_history_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "player_value_history_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_value_signal_changes: {
        Row: {
          band_pct: number | null;
          changed_on: string;
          format_config_id: string;
          from_signal: string | null;
          id: string;
          market_value: number;
          player_id: string;
          source: string;
          to_signal: string;
        };
        ComputedFields: never;
        Insert: {
          band_pct?: number | null;
          changed_on: string;
          format_config_id: string;
          from_signal?: string | null;
          id?: string;
          market_value: number;
          player_id: string;
          source: string;
          to_signal: string;
        };
        Update: {
          band_pct?: number | null;
          changed_on?: string;
          format_config_id?: string;
          from_signal?: string | null;
          id?: string;
          market_value?: number;
          player_id?: string;
          source?: string;
          to_signal?: string;
        };
        Relationships: [
          {
            foreignKeyName: "player_value_signal_changes_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "player_value_signal_changes_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_value_signals: {
        Row: {
          as_of_day: string;
          band_lower: number | null;
          band_pct: number | null;
          band_upper: number | null;
          bandwidth: number | null;
          computed_at: string;
          format_config_id: string;
          market_value: number;
          mean_30: number | null;
          model_version: number;
          player_id: string;
          points_in_window: number;
          previous_signal: string | null;
          signal: string;
          signal_since: string | null;
          source: string;
          stdev_30: number | null;
        };
        ComputedFields: never;
        Insert: {
          as_of_day: string;
          band_lower?: number | null;
          band_pct?: number | null;
          band_upper?: number | null;
          bandwidth?: number | null;
          computed_at?: string;
          format_config_id: string;
          market_value: number;
          mean_30?: number | null;
          model_version: number;
          player_id: string;
          points_in_window: number;
          previous_signal?: string | null;
          signal: string;
          signal_since?: string | null;
          source: string;
          stdev_30?: number | null;
        };
        Update: {
          as_of_day?: string;
          band_lower?: number | null;
          band_pct?: number | null;
          band_upper?: number | null;
          bandwidth?: number | null;
          computed_at?: string;
          format_config_id?: string;
          market_value?: number;
          mean_30?: number | null;
          model_version?: number;
          player_id?: string;
          points_in_window?: number;
          previous_signal?: string | null;
          signal?: string;
          signal_since?: string | null;
          source?: string;
          stdev_30?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "player_value_signals_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "player_value_signals_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_value_trends: {
        Row: {
          change_30d: number | null;
          change_30d_pct: number | null;
          change_7d: number | null;
          change_7d_pct: number | null;
          change_90d: number | null;
          change_90d_pct: number | null;
          current_value: number;
          data_points_30d: number;
          format_config_id: string;
          high_30d: number | null;
          id: string;
          low_30d: number | null;
          player_id: string;
          rank_30d_ago: number | null;
          rank_7d_ago: number | null;
          rank_90d_ago: number | null;
          rank_change_30d: number | null;
          rank_change_7d: number | null;
          rank_change_90d: number | null;
          show_trend_30d: boolean;
          show_trend_7d: boolean;
          show_trend_90d: boolean;
          source: string;
          trend_30d: string | null;
          trend_7d: string | null;
          updated_at: string;
          value_30d_ago: number | null;
          value_7d_ago: number | null;
          value_90d_ago: number | null;
          volatility_30d: number | null;
        };
        ComputedFields: never;
        Insert: {
          change_30d?: number | null;
          change_30d_pct?: number | null;
          change_7d?: number | null;
          change_7d_pct?: number | null;
          change_90d?: number | null;
          change_90d_pct?: number | null;
          current_value: number;
          data_points_30d?: number;
          format_config_id: string;
          high_30d?: number | null;
          id?: string;
          low_30d?: number | null;
          player_id: string;
          rank_30d_ago?: number | null;
          rank_7d_ago?: number | null;
          rank_90d_ago?: number | null;
          rank_change_30d?: number | null;
          rank_change_7d?: number | null;
          rank_change_90d?: number | null;
          show_trend_30d?: boolean;
          show_trend_7d?: boolean;
          show_trend_90d?: boolean;
          source: string;
          trend_30d?: string | null;
          trend_7d?: string | null;
          updated_at?: string;
          value_30d_ago?: number | null;
          value_7d_ago?: number | null;
          value_90d_ago?: number | null;
          volatility_30d?: number | null;
        };
        Update: {
          change_30d?: number | null;
          change_30d_pct?: number | null;
          change_7d?: number | null;
          change_7d_pct?: number | null;
          change_90d?: number | null;
          change_90d_pct?: number | null;
          current_value?: number;
          data_points_30d?: number;
          format_config_id?: string;
          high_30d?: number | null;
          id?: string;
          low_30d?: number | null;
          player_id?: string;
          rank_30d_ago?: number | null;
          rank_7d_ago?: number | null;
          rank_90d_ago?: number | null;
          rank_change_30d?: number | null;
          rank_change_7d?: number | null;
          rank_change_90d?: number | null;
          show_trend_30d?: boolean;
          show_trend_7d?: boolean;
          show_trend_90d?: boolean;
          source?: string;
          trend_30d?: string | null;
          trend_7d?: string | null;
          updated_at?: string;
          value_30d_ago?: number | null;
          value_7d_ago?: number | null;
          value_90d_ago?: number | null;
          volatility_30d?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "player_value_trends_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "player_value_trends_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      player_weekly_projections: {
        Row: {
          availability: string;
          game_id: string | null;
          generated_at: string;
          id: string;
          injury_status: string | null;
          metadata: Json | null;
          opponent: string | null;
          player_id: string | null;
          projected_pts_half_ppr: number | null;
          projected_pts_ppr: number | null;
          projected_pts_std: number | null;
          season: number;
          season_type: string;
          sleeper_player_id: string;
          source: string;
          stat_line: Json | null;
          team: string | null;
          updated_at: string;
          week: number;
        };
        ComputedFields: never;
        Insert: {
          availability?: string;
          game_id?: string | null;
          generated_at?: string;
          id?: string;
          injury_status?: string | null;
          metadata?: Json | null;
          opponent?: string | null;
          player_id?: string | null;
          projected_pts_half_ppr?: number | null;
          projected_pts_ppr?: number | null;
          projected_pts_std?: number | null;
          season: number;
          season_type?: string;
          sleeper_player_id: string;
          source?: string;
          stat_line?: Json | null;
          team?: string | null;
          updated_at?: string;
          week: number;
        };
        Update: {
          availability?: string;
          game_id?: string | null;
          generated_at?: string;
          id?: string;
          injury_status?: string | null;
          metadata?: Json | null;
          opponent?: string | null;
          player_id?: string | null;
          projected_pts_half_ppr?: number | null;
          projected_pts_ppr?: number | null;
          projected_pts_std?: number | null;
          season?: number;
          season_type?: string;
          sleeper_player_id?: string;
          source?: string;
          stat_line?: Json | null;
          team?: string | null;
          updated_at?: string;
          week?: number;
        };
        Relationships: [
          {
            foreignKeyName: "player_weekly_projections_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      players: {
        Row: {
          birth_date: string | null;
          college: string | null;
          created_at: string;
          draft_pick: number | null;
          draft_round: number | null;
          draft_year: number | null;
          eligible_positions: string[];
          external_ids: NonNullable<Json>;
          first_name: string;
          full_name: string | null;
          height_inches: number | null;
          id: string;
          internal_attributes: NonNullable<Json>;
          last_name: string;
          metadata: NonNullable<Json>;
          position: string;
          search_last_name: string | null;
          search_name: string | null;
          sleeper_slug_tail: string | null;
          slug: string;
          source_synced_at: NonNullable<Json>;
          status: string;
          team: string | null;
          updated_at: string;
          weight_lbs: number | null;
          years_experience: number | null;
        };
        ComputedFields: never;
        Insert: {
          birth_date?: string | null;
          college?: string | null;
          created_at?: string;
          draft_pick?: number | null;
          draft_round?: number | null;
          draft_year?: number | null;
          eligible_positions?: string[];
          external_ids?: NonNullable<Json>;
          first_name: string;
          full_name?: never;
          height_inches?: number | null;
          id?: string;
          internal_attributes?: NonNullable<Json>;
          last_name: string;
          metadata?: NonNullable<Json>;
          position: string;
          search_last_name?: never;
          search_name?: never;
          sleeper_slug_tail?: never;
          slug: string;
          source_synced_at?: NonNullable<Json>;
          status?: string;
          team?: string | null;
          updated_at?: string;
          weight_lbs?: number | null;
          years_experience?: number | null;
        };
        Update: {
          birth_date?: string | null;
          college?: string | null;
          created_at?: string;
          draft_pick?: number | null;
          draft_round?: number | null;
          draft_year?: number | null;
          eligible_positions?: string[];
          external_ids?: NonNullable<Json>;
          first_name?: string;
          full_name?: never;
          height_inches?: number | null;
          id?: string;
          internal_attributes?: NonNullable<Json>;
          last_name?: string;
          metadata?: NonNullable<Json>;
          position?: string;
          search_last_name?: never;
          search_name?: never;
          sleeper_slug_tail?: never;
          slug?: string;
          source_synced_at?: NonNullable<Json>;
          status?: string;
          team?: string | null;
          updated_at?: string;
          weight_lbs?: number | null;
          years_experience?: number | null;
        };
        Relationships: [];
      };
      positional_war_curves: {
        Row: {
          avg_seated_points: number | null;
          cliff_rank: number | null;
          computed_at: string;
          curve: NonNullable<Json>;
          deficit: number | null;
          fingerprint: string;
          first_league_id: string | null;
          from_week: number;
          inputs_digest: NonNullable<Json>;
          model_version: string;
          position: string;
          replacement_points: number | null;
          shallow_pool: boolean;
          structural_demand: number;
          through_week: number;
          war_at_demand: number | null;
          war_rank_1: number | null;
          weekly_diagnostics: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          avg_seated_points?: number | null;
          cliff_rank?: number | null;
          computed_at?: string;
          curve?: NonNullable<Json>;
          deficit?: number | null;
          fingerprint: string;
          first_league_id?: string | null;
          from_week: number;
          inputs_digest: NonNullable<Json>;
          model_version: string;
          position: string;
          replacement_points?: number | null;
          shallow_pool?: boolean;
          structural_demand: number;
          through_week: number;
          war_at_demand?: number | null;
          war_rank_1?: number | null;
          weekly_diagnostics?: NonNullable<Json>;
        };
        Update: {
          avg_seated_points?: number | null;
          cliff_rank?: number | null;
          computed_at?: string;
          curve?: NonNullable<Json>;
          deficit?: number | null;
          fingerprint?: string;
          first_league_id?: string | null;
          from_week?: number;
          inputs_digest?: NonNullable<Json>;
          model_version?: string;
          position?: string;
          replacement_points?: number | null;
          shallow_pool?: boolean;
          structural_demand?: number;
          through_week?: number;
          war_at_demand?: number | null;
          war_rank_1?: number | null;
          weekly_diagnostics?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "positional_war_curves_first_league_id_fkey";
            columns: ["first_league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          badge: string | null;
          created_at: string;
          currency: string;
          description: string | null;
          display_order: number;
          family: string;
          features: NonNullable<Json>;
          id: string;
          intake_form: string;
          is_active: boolean;
          membership_plan: string | null;
          name: string;
          placements: string[];
          price_cents: number;
          requires_league_context: boolean;
          slug: string;
          tagline: string | null;
          tier_rank: number;
          turnaround_days: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          badge?: string | null;
          created_at?: string;
          currency?: string;
          description?: string | null;
          display_order?: number;
          family: string;
          features?: NonNullable<Json>;
          id?: string;
          intake_form?: string;
          is_active?: boolean;
          membership_plan?: string | null;
          name: string;
          placements?: string[];
          price_cents: number;
          requires_league_context?: boolean;
          slug: string;
          tagline?: string | null;
          tier_rank?: number;
          turnaround_days?: number;
          updated_at?: string;
        };
        Update: {
          badge?: string | null;
          created_at?: string;
          currency?: string;
          description?: string | null;
          display_order?: number;
          family?: string;
          features?: NonNullable<Json>;
          id?: string;
          intake_form?: string;
          is_active?: boolean;
          membership_plan?: string | null;
          name?: string;
          placements?: string[];
          price_cents?: number;
          requires_league_context?: boolean;
          slug?: string;
          tagline?: string | null;
          tier_rank?: number;
          turnaround_days?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      ranking_builder_runs: {
        Row: {
          answer_count: number;
          answers: NonNullable<Json>;
          board_id: string;
          checkpoint_count: number;
          created_at: string;
          id: string;
          setup: NonNullable<Json>;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          answer_count?: number;
          answers?: NonNullable<Json>;
          board_id: string;
          checkpoint_count?: number;
          created_at?: string;
          id?: string;
          setup: NonNullable<Json>;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          answer_count?: number;
          answers?: NonNullable<Json>;
          board_id?: string;
          checkpoint_count?: number;
          created_at?: string;
          id?: string;
          setup?: NonNullable<Json>;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ranking_builder_runs_board_id_fkey";
            columns: ["board_id"];
            isOneToOne: true;
            referencedRelation: "user_ranking_boards";
            referencedColumns: ["id"];
          },
        ];
      };
      ranking_builder_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      ranking_guest_boards: {
        Row: {
          actor_key: string | null;
          answer_count: number;
          created_at: string;
          format_config_id: string | null;
          guest_id: string;
          id: string;
          includes_defenders: boolean;
          left_off_player_ids: string[];
          name: string;
          player_ids: string[];
          run_answers: NonNullable<Json>;
          run_setup: Json | null;
          scope: string;
          seed_source_slug: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          actor_key?: string | null;
          answer_count?: number;
          created_at?: string;
          format_config_id?: string | null;
          guest_id: string;
          id?: string;
          includes_defenders?: boolean;
          left_off_player_ids?: string[];
          name?: string;
          player_ids?: string[];
          run_answers?: NonNullable<Json>;
          run_setup?: Json | null;
          scope: string;
          seed_source_slug?: string | null;
          updated_at?: string;
        };
        Update: {
          actor_key?: string | null;
          answer_count?: number;
          created_at?: string;
          format_config_id?: string | null;
          guest_id?: string;
          id?: string;
          includes_defenders?: boolean;
          left_off_player_ids?: string[];
          name?: string;
          player_ids?: string[];
          run_answers?: NonNullable<Json>;
          run_setup?: Json | null;
          scope?: string;
          seed_source_slug?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ranking_guest_boards_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      rankings: {
        Row: {
          confidence: string | null;
          format_config_id: string;
          generated_at: string;
          id: string;
          metadata: Json | null;
          notes: string | null;
          overall_rank: number;
          player_id: string;
          position_rank: number;
          season: number;
          source: string;
          tier: number | null;
          trend: string | null;
          week: number | null;
        };
        ComputedFields: never;
        Insert: {
          confidence?: string | null;
          format_config_id: string;
          generated_at?: string;
          id?: string;
          metadata?: Json | null;
          notes?: string | null;
          overall_rank: number;
          player_id: string;
          position_rank: number;
          season: number;
          source: string;
          tier?: number | null;
          trend?: string | null;
          week?: number | null;
        };
        Update: {
          confidence?: string | null;
          format_config_id?: string;
          generated_at?: string;
          id?: string;
          metadata?: Json | null;
          notes?: string | null;
          overall_rank?: number;
          player_id?: string;
          position_rank?: number;
          season?: number;
          source?: string;
          tier?: number | null;
          trend?: string | null;
          week?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "rankings_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "rankings_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      rate_limit_hits: {
        Row: {
          bucket: string;
          key: string;
          request_count: number;
          updated_at: string;
          window_started_at: string;
        };
        ComputedFields: never;
        Insert: {
          bucket: string;
          key: string;
          request_count?: number;
          updated_at?: string;
          window_started_at?: string;
        };
        Update: {
          bucket?: string;
          key?: string;
          request_count?: number;
          updated_at?: string;
          window_started_at?: string;
        };
        Relationships: [];
      };
      relay_players: {
        Row: {
          is_primary: boolean;
          player_id: string;
          relay_id: string;
        };
        ComputedFields: never;
        Insert: {
          is_primary?: boolean;
          player_id: string;
          relay_id: string;
        };
        Update: {
          is_primary?: boolean;
          player_id?: string;
          relay_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "relay_players_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relay_players_relay_id_fkey";
            columns: ["relay_id"];
            isOneToOne: false;
            referencedRelation: "relays";
            referencedColumns: ["id"];
          },
        ];
      };
      relay_previous_slugs: {
        Row: {
          created_at: string;
          old_slug: string;
          relay_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          old_slug: string;
          relay_id: string;
        };
        Update: {
          created_at?: string;
          old_slug?: string;
          relay_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "relay_previous_slugs_relay_id_fkey";
            columns: ["relay_id"];
            isOneToOne: false;
            referencedRelation: "relays";
            referencedColumns: ["id"];
          },
        ];
      };
      relay_teams: {
        Row: {
          relay_id: string;
          team_id: string;
        };
        ComputedFields: never;
        Insert: {
          relay_id: string;
          team_id: string;
        };
        Update: {
          relay_id?: string;
          team_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "relay_teams_relay_id_fkey";
            columns: ["relay_id"];
            isOneToOne: false;
            referencedRelation: "relays";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relay_teams_team_id_fkey";
            columns: ["team_id"];
            isOneToOne: false;
            referencedRelation: "nfl_teams";
            referencedColumns: ["id"];
          },
        ];
      };
      relays: {
        Row: {
          availability: string | null;
          brief_id: string | null;
          category_id: string | null;
          created_at: string;
          discord_card_ingestion_id: string | null;
          facts: NonNullable<Json>;
          follows_relay_id: string | null;
          headline: string;
          id: string;
          ingestion_id: string;
          kind: string;
          relevance_tier: number;
          season: string;
          slug: string;
          source_handle: string;
          source_posted_at: string;
          source_url: string;
          status: string;
          status_reason: string | null;
          tags: string[];
          timeline: string | null;
          updated_at: string;
          week: number | null;
        };
        ComputedFields: never;
        Insert: {
          availability?: string | null;
          brief_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          discord_card_ingestion_id?: string | null;
          facts?: NonNullable<Json>;
          follows_relay_id?: string | null;
          headline: string;
          id?: string;
          ingestion_id: string;
          kind: string;
          relevance_tier: number;
          season: string;
          slug: string;
          source_handle: string;
          source_posted_at: string;
          source_url: string;
          status?: string;
          status_reason?: string | null;
          tags?: string[];
          timeline?: string | null;
          updated_at?: string;
          week?: number | null;
        };
        Update: {
          availability?: string | null;
          brief_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          discord_card_ingestion_id?: string | null;
          facts?: NonNullable<Json>;
          follows_relay_id?: string | null;
          headline?: string;
          id?: string;
          ingestion_id?: string;
          kind?: string;
          relevance_tier?: number;
          season?: string;
          slug?: string;
          source_handle?: string;
          source_posted_at?: string;
          source_url?: string;
          status?: string;
          status_reason?: string | null;
          tags?: string[];
          timeline?: string | null;
          updated_at?: string;
          week?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "relays_brief_id_fkey";
            columns: ["brief_id"];
            isOneToOne: false;
            referencedRelation: "articles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relays_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "news_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relays_discord_card_ingestion_id_fkey";
            columns: ["discord_card_ingestion_id"];
            isOneToOne: false;
            referencedRelation: "news_ingestions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relays_follows_relay_id_fkey";
            columns: ["follows_relay_id"];
            isOneToOne: false;
            referencedRelation: "relays";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relays_ingestion_id_fkey";
            columns: ["ingestion_id"];
            isOneToOne: true;
            referencedRelation: "news_ingestions";
            referencedColumns: ["id"];
          },
        ];
      };
      role_audit: {
        Row: {
          action: string;
          actor_user_id: string | null;
          created_at: string;
          detail: NonNullable<Json>;
          id: string;
          role_id: string | null;
          target_user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_user_id?: string | null;
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          role_id?: string | null;
          target_user_id?: string | null;
        };
        Update: {
          action?: string;
          actor_user_id?: string | null;
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          role_id?: string | null;
          target_user_id?: string | null;
        };
        Relationships: [];
      };
      role_permissions: {
        Row: {
          permission_key: string;
          role_id: string;
        };
        ComputedFields: never;
        Insert: {
          permission_key: string;
          role_id: string;
        };
        Update: {
          permission_key?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "role_permissions_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      roles: {
        Row: {
          badge_label: string;
          badge_style: string;
          created_at: string;
          description: string;
          id: string;
          is_system: boolean;
          name: string;
          slug: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          badge_label: string;
          badge_style: string;
          created_at?: string;
          description?: string;
          id?: string;
          is_system?: boolean;
          name: string;
          slug: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          badge_label?: string;
          badge_style?: string;
          created_at?: string;
          description?: string;
          id?: string;
          is_system?: boolean;
          name?: string;
          slug?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      rosters: {
        Row: {
          co_owners: NonNullable<Json>;
          created_at: string;
          draft_pick_assets: NonNullable<Json>;
          id: string;
          league_id: string;
          losses: number;
          metadata: NonNullable<Json>;
          owner_user_id: string | null;
          player_ids: NonNullable<Json>;
          points_against: number;
          points_for: number;
          reserve_ids: NonNullable<Json>;
          sleeper_roster_id: number;
          starter_ids: NonNullable<Json>;
          taxi_ids: NonNullable<Json>;
          ties: number;
          updated_at: string;
          waiver_budget: number | null;
          waiver_position: number | null;
          wins: number;
        };
        ComputedFields: never;
        Insert: {
          co_owners?: NonNullable<Json>;
          created_at?: string;
          draft_pick_assets?: NonNullable<Json>;
          id?: string;
          league_id: string;
          losses?: number;
          metadata?: NonNullable<Json>;
          owner_user_id?: string | null;
          player_ids?: NonNullable<Json>;
          points_against?: number;
          points_for?: number;
          reserve_ids?: NonNullable<Json>;
          sleeper_roster_id: number;
          starter_ids?: NonNullable<Json>;
          taxi_ids?: NonNullable<Json>;
          ties?: number;
          updated_at?: string;
          waiver_budget?: number | null;
          waiver_position?: number | null;
          wins?: number;
        };
        Update: {
          co_owners?: NonNullable<Json>;
          created_at?: string;
          draft_pick_assets?: NonNullable<Json>;
          id?: string;
          league_id?: string;
          losses?: number;
          metadata?: NonNullable<Json>;
          owner_user_id?: string | null;
          player_ids?: NonNullable<Json>;
          points_against?: number;
          points_for?: number;
          reserve_ids?: NonNullable<Json>;
          sleeper_roster_id?: number;
          starter_ids?: NonNullable<Json>;
          taxi_ids?: NonNullable<Json>;
          ties?: number;
          updated_at?: string;
          waiver_budget?: number | null;
          waiver_position?: number | null;
          wins?: number;
        };
        Relationships: [
          {
            foreignKeyName: "rosters_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
        ];
      };
      signal_check_analyses: {
        Row: {
          adjusted_values: NonNullable<Json>;
          confidence: string | null;
          created_at: string;
          format_config_id: string | null;
          format_detection_evidence: Json | null;
          format_slug: string;
          id: string;
          input_assets: NonNullable<Json>;
          is_public: boolean;
          margin: number | null;
          public_payload: Json | null;
          public_share_id: string;
          raw_values: NonNullable<Json>;
          rule_interpreter_version: string;
          rule_trace: NonNullable<Json>;
          ruleset_version: number | null;
          side_totals_post: NonNullable<Json>;
          side_totals_pre: NonNullable<Json>;
          sleeper_context: Json | null;
          trade_shape: string | null;
          user_id: string | null;
          value_captured_at: string | null;
          value_engine_version: string;
          value_source_slug: string;
          verdict_label: string;
          winner_side: string | null;
        };
        ComputedFields: never;
        Insert: {
          adjusted_values?: NonNullable<Json>;
          confidence?: string | null;
          created_at?: string;
          format_config_id?: string | null;
          format_detection_evidence?: Json | null;
          format_slug: string;
          id?: string;
          input_assets?: NonNullable<Json>;
          is_public?: boolean;
          margin?: number | null;
          public_payload?: Json | null;
          public_share_id: string;
          raw_values?: NonNullable<Json>;
          rule_interpreter_version: string;
          rule_trace?: NonNullable<Json>;
          ruleset_version?: number | null;
          side_totals_post?: NonNullable<Json>;
          side_totals_pre?: NonNullable<Json>;
          sleeper_context?: Json | null;
          trade_shape?: string | null;
          user_id?: string | null;
          value_captured_at?: string | null;
          value_engine_version: string;
          value_source_slug: string;
          verdict_label: string;
          winner_side?: string | null;
        };
        Update: {
          adjusted_values?: NonNullable<Json>;
          confidence?: string | null;
          created_at?: string;
          format_config_id?: string | null;
          format_detection_evidence?: Json | null;
          format_slug?: string;
          id?: string;
          input_assets?: NonNullable<Json>;
          is_public?: boolean;
          margin?: number | null;
          public_payload?: Json | null;
          public_share_id?: string;
          raw_values?: NonNullable<Json>;
          rule_interpreter_version?: string;
          rule_trace?: NonNullable<Json>;
          ruleset_version?: number | null;
          side_totals_post?: NonNullable<Json>;
          side_totals_pre?: NonNullable<Json>;
          sleeper_context?: Json | null;
          trade_shape?: string | null;
          user_id?: string | null;
          value_captured_at?: string | null;
          value_engine_version?: string;
          value_source_slug?: string;
          verdict_label?: string;
          winner_side?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "signal_check_analyses_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      signal_check_audit_log: {
        Row: {
          action: string;
          actor_user_id: string | null;
          after: Json | null;
          before: Json | null;
          created_at: string;
          id: string;
          target: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_user_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          created_at?: string;
          id?: string;
          target?: string | null;
        };
        Update: {
          action?: string;
          actor_user_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          created_at?: string;
          id?: string;
          target?: string | null;
        };
        Relationships: [];
      };
      signal_check_regression_cases: {
        Row: {
          admin_notes: string | null;
          created_at: string;
          created_by: string | null;
          expected_confidence: string | null;
          expected_margin_max: number | null;
          expected_margin_min: number | null;
          expected_trade_shape: string | null;
          expected_verdict: string | null;
          format_slug: string;
          id: string;
          input_assets: NonNullable<Json>;
          label: string;
          tolerance: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admin_notes?: string | null;
          created_at?: string;
          created_by?: string | null;
          expected_confidence?: string | null;
          expected_margin_max?: number | null;
          expected_margin_min?: number | null;
          expected_trade_shape?: string | null;
          expected_verdict?: string | null;
          format_slug: string;
          id?: string;
          input_assets?: NonNullable<Json>;
          label: string;
          tolerance?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          admin_notes?: string | null;
          created_at?: string;
          created_by?: string | null;
          expected_confidence?: string | null;
          expected_margin_max?: number | null;
          expected_margin_min?: number | null;
          expected_trade_shape?: string | null;
          expected_verdict?: string | null;
          format_slug?: string;
          id?: string;
          input_assets?: NonNullable<Json>;
          label?: string;
          tolerance?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [];
      };
      signal_check_rules: {
        Row: {
          action: NonNullable<Json>;
          admin_label: string;
          condition: NonNullable<Json>;
          created_at: string;
          enabled: boolean;
          id: string;
          internal_description: string | null;
          max_adjustment: Json | null;
          phase: string;
          public_explanation_template: string;
          ruleset_id: string;
          scope: string;
          sort_order: number;
          stack_group: string | null;
          stackable: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          action?: NonNullable<Json>;
          admin_label: string;
          condition?: NonNullable<Json>;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          internal_description?: string | null;
          max_adjustment?: Json | null;
          phase: string;
          public_explanation_template?: string;
          ruleset_id: string;
          scope: string;
          sort_order?: number;
          stack_group?: string | null;
          stackable?: boolean;
          updated_at?: string;
        };
        Update: {
          action?: NonNullable<Json>;
          admin_label?: string;
          condition?: NonNullable<Json>;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          internal_description?: string | null;
          max_adjustment?: Json | null;
          phase?: string;
          public_explanation_template?: string;
          ruleset_id?: string;
          scope?: string;
          sort_order?: number;
          stack_group?: string | null;
          stackable?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "signal_check_rules_ruleset_id_fkey";
            columns: ["ruleset_id"];
            isOneToOne: false;
            referencedRelation: "signal_check_rulesets";
            referencedColumns: ["id"];
          },
        ];
      };
      signal_check_rulesets: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          label: string | null;
          notes: string | null;
          published_at: string | null;
          status: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          label?: string | null;
          notes?: string | null;
          published_at?: string | null;
          status?: string;
          version: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          label?: string | null;
          notes?: string | null;
          published_at?: string | null;
          status?: string;
          version?: number;
        };
        Relationships: [];
      };
      signal_scout_activity_counters: {
        Row: {
          action: string;
          count: number;
          game_date: string;
          identity_key: string;
          last_at: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          count?: number;
          game_date: string;
          identity_key: string;
          last_at?: string;
        };
        Update: {
          action?: string;
          count?: number;
          game_date?: string;
          identity_key?: string;
          last_at?: string;
        };
        Relationships: [];
      };
      signal_scout_daily_scores: {
        Row: {
          first_play_at: string;
          game_date: string;
          points: number;
          rounds: number;
          user_id: string;
          wins: number;
        };
        ComputedFields: never;
        Insert: {
          first_play_at?: string;
          game_date: string;
          points?: number;
          rounds?: number;
          user_id: string;
          wins?: number;
        };
        Update: {
          first_play_at?: string;
          game_date?: string;
          points?: number;
          rounds?: number;
          user_id?: string;
          wins?: number;
        };
        Relationships: [];
      };
      signal_scout_guesses: {
        Row: {
          created_at: string;
          guess_number: number;
          guessed_player_id: string;
          is_correct: boolean;
          round_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          guess_number: number;
          guessed_player_id: string;
          is_correct: boolean;
          round_id: string;
        };
        Update: {
          created_at?: string;
          guess_number?: number;
          guessed_player_id?: string;
          is_correct?: boolean;
          round_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "signal_scout_guesses_guessed_player_id_fkey";
            columns: ["guessed_player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "signal_scout_guesses_round_id_fkey";
            columns: ["round_id"];
            isOneToOne: false;
            referencedRelation: "signal_scout_rounds";
            referencedColumns: ["id"];
          },
        ];
      };
      signal_scout_player_overrides: {
        Row: {
          admin_note: string | null;
          is_hidden: boolean;
          player_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          admin_note?: string | null;
          is_hidden?: boolean;
          player_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          admin_note?: string | null;
          is_hidden?: boolean;
          player_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "signal_scout_player_overrides_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: true;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      signal_scout_round_clues: {
        Row: {
          clue_key: string;
          cost: number;
          display_value: string;
          is_revealed: boolean;
          label: string;
          reveal_order: number | null;
          revealed_at: string | null;
          round_id: string;
          specificity: number;
          tier: string;
        };
        ComputedFields: never;
        Insert: {
          clue_key: string;
          cost: number;
          display_value: string;
          is_revealed?: boolean;
          label: string;
          reveal_order?: number | null;
          revealed_at?: string | null;
          round_id: string;
          specificity: number;
          tier: string;
        };
        Update: {
          clue_key?: string;
          cost?: number;
          display_value?: string;
          is_revealed?: boolean;
          label?: string;
          reveal_order?: number | null;
          revealed_at?: string | null;
          round_id?: string;
          specificity?: number;
          tier?: string;
        };
        Relationships: [
          {
            foreignKeyName: "signal_scout_round_clues_round_id_fkey";
            columns: ["round_id"];
            isOneToOne: false;
            referencedRelation: "signal_scout_rounds";
            referencedColumns: ["id"];
          },
        ];
      };
      signal_scout_rounds: {
        Row: {
          burned_out_at: string | null;
          completed_at: string | null;
          game_date: string;
          guest_id: string | null;
          hints_used: number;
          id: string;
          ip_hash: string | null;
          score_available: number;
          score_awarded: number;
          settings_snapshot: NonNullable<Json>;
          started_at: string;
          status: string;
          target_player_id: string;
          tier_purchases: NonNullable<Json>;
          user_id: string | null;
          wrong_guess_count: number;
        };
        ComputedFields: never;
        Insert: {
          burned_out_at?: string | null;
          completed_at?: string | null;
          game_date?: string;
          guest_id?: string | null;
          hints_used?: number;
          id?: string;
          ip_hash?: string | null;
          score_available: number;
          score_awarded?: number;
          settings_snapshot: NonNullable<Json>;
          started_at?: string;
          status?: string;
          target_player_id: string;
          tier_purchases?: NonNullable<Json>;
          user_id?: string | null;
          wrong_guess_count?: number;
        };
        Update: {
          burned_out_at?: string | null;
          completed_at?: string | null;
          game_date?: string;
          guest_id?: string | null;
          hints_used?: number;
          id?: string;
          ip_hash?: string | null;
          score_available?: number;
          score_awarded?: number;
          settings_snapshot?: NonNullable<Json>;
          started_at?: string;
          status?: string;
          target_player_id?: string;
          tier_purchases?: NonNullable<Json>;
          user_id?: string | null;
          wrong_guess_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "signal_scout_rounds_target_player_id_fkey";
            columns: ["target_player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      signal_scout_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      signal_scout_user_stats: {
        Row: {
          best_daily_streak: number;
          best_signal_streak: number;
          current_daily_streak: number;
          current_signal_streak: number;
          first_played_at: string;
          hidden_at: string | null;
          hidden_by: string | null;
          hidden_from_leaderboards: boolean;
          hidden_reason: string | null;
          last_played_date: string | null;
          rounds_burned: number;
          rounds_failed: number;
          rounds_played: number;
          rounds_skipped: number;
          rounds_solved_late: number;
          rounds_won: number;
          total_hints: number;
          total_points: number;
          total_wrong_guesses: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          best_daily_streak?: number;
          best_signal_streak?: number;
          current_daily_streak?: number;
          current_signal_streak?: number;
          first_played_at?: string;
          hidden_at?: string | null;
          hidden_by?: string | null;
          hidden_from_leaderboards?: boolean;
          hidden_reason?: string | null;
          last_played_date?: string | null;
          rounds_burned?: number;
          rounds_failed?: number;
          rounds_played?: number;
          rounds_skipped?: number;
          rounds_solved_late?: number;
          rounds_won?: number;
          total_hints?: number;
          total_points?: number;
          total_wrong_guesses?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          best_daily_streak?: number;
          best_signal_streak?: number;
          current_daily_streak?: number;
          current_signal_streak?: number;
          first_played_at?: string;
          hidden_at?: string | null;
          hidden_by?: string | null;
          hidden_from_leaderboards?: boolean;
          hidden_reason?: string | null;
          last_played_date?: string | null;
          rounds_burned?: number;
          rounds_failed?: number;
          rounds_played?: number;
          rounds_skipped?: number;
          rounds_solved_late?: number;
          rounds_won?: number;
          total_hints?: number;
          total_points?: number;
          total_wrong_guesses?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      site_layout_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      sleeper_account_limits: {
        Row: {
          first_saved_at: string;
          last_changed_at: string | null;
          sleeper_user_id: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          first_saved_at?: string;
          last_changed_at?: string | null;
          sleeper_user_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          first_saved_at?: string;
          last_changed_at?: string | null;
          sleeper_user_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      sleeper_account_resets: {
        Row: {
          admin_user_id: string | null;
          cleared_account: boolean;
          created_at: string;
          id: string;
          previous_last_changed_at: string | null;
          previous_sleeper_user_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          admin_user_id?: string | null;
          cleared_account: boolean;
          created_at?: string;
          id?: string;
          previous_last_changed_at?: string | null;
          previous_sleeper_user_id?: string | null;
          user_id: string;
        };
        Update: {
          admin_user_id?: string | null;
          cleared_account?: boolean;
          created_at?: string;
          id?: string;
          previous_last_changed_at?: string | null;
          previous_sleeper_user_id?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      source_registry: {
        Row: {
          created_at: string;
          data_type: string[];
          description: string | null;
          display_name: string;
          is_active: boolean;
          is_default: boolean;
          priority: number;
          slug: string;
          supported_format_slugs: string[] | null;
          update_cadence: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          data_type: string[];
          description?: string | null;
          display_name: string;
          is_active?: boolean;
          is_default?: boolean;
          priority: number;
          slug: string;
          supported_format_slugs?: string[] | null;
          update_cadence?: string;
        };
        Update: {
          created_at?: string;
          data_type?: string[];
          description?: string | null;
          display_name?: string;
          is_active?: boolean;
          is_default?: boolean;
          priority?: number;
          slug?: string;
          supported_format_slugs?: string[] | null;
          update_cadence?: string;
        };
        Relationships: [];
      };
      stripe_customers: {
        Row: {
          created_at: string;
          livemode: boolean;
          stripe_customer_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          livemode: boolean;
          stripe_customer_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          livemode?: boolean;
          stripe_customer_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      trade_suggestion_declines: {
        Row: {
          declined_at: string;
          expires_at: string;
          id: string;
          sleeper_league_id: string;
          suggestion_key: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          declined_at?: string;
          expires_at?: string;
          id?: string;
          sleeper_league_id: string;
          suggestion_key: string;
          user_id: string;
        };
        Update: {
          declined_at?: string;
          expires_at?: string;
          id?: string;
          sleeper_league_id?: string;
          suggestion_key?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      trade_suggestion_saves: {
        Row: {
          grade: Json | null;
          id: string;
          league_name: string | null;
          saved_at: string;
          sleeper_league_id: string;
          snapshot: NonNullable<Json>;
          suggestion_key: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          grade?: Json | null;
          id?: string;
          league_name?: string | null;
          saved_at?: string;
          sleeper_league_id: string;
          snapshot: NonNullable<Json>;
          suggestion_key: string;
          user_id: string;
        };
        Update: {
          grade?: Json | null;
          id?: string;
          league_name?: string | null;
          saved_at?: string;
          sleeper_league_id?: string;
          snapshot?: NonNullable<Json>;
          suggestion_key?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_bookmarks: {
        Row: {
          created_at: string;
          id: string;
          label: string;
          path: string;
          sort_order: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          label: string;
          path: string;
          sort_order?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          label?: string;
          path?: string;
          sort_order?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_draft_tracker_picks: {
        Row: {
          created_at: string;
          id: string;
          player_id: string;
          team_slot: number | null;
          tracker_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          player_id: string;
          team_slot?: number | null;
          tracker_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          player_id?: string;
          team_slot?: number | null;
          tracker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_draft_tracker_picks_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_draft_tracker_picks_tracker_id_fkey";
            columns: ["tracker_id"];
            isOneToOne: false;
            referencedRelation: "user_draft_tracker_pick_counts";
            referencedColumns: ["tracker_id"];
          },
          {
            foreignKeyName: "user_draft_tracker_picks_tracker_id_fkey";
            columns: ["tracker_id"];
            isOneToOne: false;
            referencedRelation: "user_draft_trackers";
            referencedColumns: ["id"];
          },
        ];
      };
      user_draft_trackers: {
        Row: {
          created_at: string;
          format_config_id: string;
          id: string;
          my_team_slot: number;
          name: string;
          order_by: string;
          status: string;
          team_count: number;
          team_names: NonNullable<Json>;
          tracking_mode: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          format_config_id: string;
          id?: string;
          my_team_slot?: number;
          name: string;
          order_by?: string;
          status?: string;
          team_count?: number;
          team_names?: NonNullable<Json>;
          tracking_mode?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          format_config_id?: string;
          id?: string;
          my_team_slot?: number;
          name?: string;
          order_by?: string;
          status?: string;
          team_count?: number;
          team_names?: NonNullable<Json>;
          tracking_mode?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_draft_trackers_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      user_preferences: {
        Row: {
          avatar_path: string | null;
          bio: string | null;
          bookmarks_bar_enabled: boolean;
          created_at: string;
          current_sleeper_league_id: string | null;
          default_format_config_id: string | null;
          default_source_slug: string | null;
          first_name: string | null;
          is_admin: boolean;
          last_name: string | null;
          mock_draft_tray_dock: string;
          mock_draft_tray_wide: boolean;
          sleeper_league_settings: NonNullable<Json>;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          bio?: string | null;
          bookmarks_bar_enabled?: boolean;
          created_at?: string;
          current_sleeper_league_id?: string | null;
          default_format_config_id?: string | null;
          default_source_slug?: string | null;
          first_name?: string | null;
          is_admin?: boolean;
          last_name?: string | null;
          mock_draft_tray_dock?: string;
          mock_draft_tray_wide?: boolean;
          sleeper_league_settings?: NonNullable<Json>;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          avatar_path?: string | null;
          bio?: string | null;
          bookmarks_bar_enabled?: boolean;
          created_at?: string;
          current_sleeper_league_id?: string | null;
          default_format_config_id?: string | null;
          default_source_slug?: string | null;
          first_name?: string | null;
          is_admin?: boolean;
          last_name?: string | null;
          mock_draft_tray_dock?: string;
          mock_draft_tray_wide?: boolean;
          sleeper_league_settings?: NonNullable<Json>;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_preferences_default_format_config_id_fkey";
            columns: ["default_format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_preferences_default_source_slug_fkey";
            columns: ["default_source_slug"];
            isOneToOne: false;
            referencedRelation: "source_registry";
            referencedColumns: ["slug"];
          },
        ];
      };
      user_ranking_board_players: {
        Row: {
          board_id: string;
          created_at: string;
          id: string;
          player_id: string;
          rank_position: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          board_id: string;
          created_at?: string;
          id?: string;
          player_id: string;
          rank_position: number;
          updated_at?: string;
        };
        Update: {
          board_id?: string;
          created_at?: string;
          id?: string;
          player_id?: string;
          rank_position?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_ranking_board_players_board_id_fkey";
            columns: ["board_id"];
            isOneToOne: false;
            referencedRelation: "user_ranking_boards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_ranking_board_players_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      user_ranking_boards: {
        Row: {
          community_opt_out: boolean;
          created_at: string;
          format_config_id: string | null;
          id: string;
          includes_defenders: boolean;
          left_off_player_ids: string[];
          name: string;
          request_key: string | null;
          scope: string;
          seed_source_slug: string | null;
          tier_breaks: number[];
          tier_labels: NonNullable<Json>;
          tiers_enabled: boolean;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          community_opt_out?: boolean;
          created_at?: string;
          format_config_id?: string | null;
          id?: string;
          includes_defenders?: boolean;
          left_off_player_ids?: string[];
          name: string;
          request_key?: string | null;
          scope?: string;
          seed_source_slug?: string | null;
          tier_breaks?: number[];
          tier_labels?: NonNullable<Json>;
          tiers_enabled?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          community_opt_out?: boolean;
          created_at?: string;
          format_config_id?: string | null;
          id?: string;
          includes_defenders?: boolean;
          left_off_player_ids?: string[];
          name?: string;
          request_key?: string | null;
          scope?: string;
          seed_source_slug?: string | null;
          tier_breaks?: number[];
          tier_labels?: NonNullable<Json>;
          tiers_enabled?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_ranking_boards_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          granted_at: string;
          granted_by: string | null;
          role_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          granted_at?: string;
          granted_by?: string | null;
          role_id: string;
          user_id: string;
        };
        Update: {
          granted_at?: string;
          granted_by?: string | null;
          role_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      vote_matchups: {
        Row: {
          analysis_generated_at: string | null;
          analysis_md: string | null;
          created_at: string;
          format_config_id: string;
          id: string;
          is_active: boolean;
          player_a_id: string;
          player_b_id: string;
          season: number;
          slug: string;
          votes_a: number;
          votes_b: number;
          week: number | null;
        };
        ComputedFields: never;
        Insert: {
          analysis_generated_at?: string | null;
          analysis_md?: string | null;
          created_at?: string;
          format_config_id: string;
          id?: string;
          is_active?: boolean;
          player_a_id: string;
          player_b_id: string;
          season: number;
          slug: string;
          votes_a?: number;
          votes_b?: number;
          week?: number | null;
        };
        Update: {
          analysis_generated_at?: string | null;
          analysis_md?: string | null;
          created_at?: string;
          format_config_id?: string;
          id?: string;
          is_active?: boolean;
          player_a_id?: string;
          player_b_id?: string;
          season?: number;
          slug?: string;
          votes_a?: number;
          votes_b?: number;
          week?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "vote_matchups_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vote_matchups_player_a_id_fkey";
            columns: ["player_a_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vote_matchups_player_b_id_fkey";
            columns: ["player_b_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      votes: {
        Row: {
          chose: string;
          id: string;
          matchup_id: string;
          user_id: string;
          voted_at: string;
        };
        ComputedFields: never;
        Insert: {
          chose: string;
          id?: string;
          matchup_id: string;
          user_id: string;
          voted_at?: string;
        };
        Update: {
          chose?: string;
          id?: string;
          matchup_id?: string;
          user_id?: string;
          voted_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "votes_matchup_id_fkey";
            columns: ["matchup_id"];
            isOneToOne: false;
            referencedRelation: "vote_matchups";
            referencedColumns: ["id"];
          },
        ];
      };
      waiver_pickup_showcases: {
        Row: {
          built_at: string;
          leagues_count: number;
          players: NonNullable<Json>;
          season: number;
        };
        ComputedFields: never;
        Insert: {
          built_at?: string;
          leagues_count: number;
          players?: NonNullable<Json>;
          season: number;
        };
        Update: {
          built_at?: string;
          leagues_count?: number;
          players?: NonNullable<Json>;
          season?: number;
        };
        Relationships: [];
      };
      waiver_wire_boards: {
        Row: {
          board: NonNullable<Json>;
          format_config_id: string;
          projection_source: string;
          saved_at: string;
          season: number;
          source: string;
          week: number;
        };
        ComputedFields: never;
        Insert: {
          board: NonNullable<Json>;
          format_config_id: string;
          projection_source: string;
          saved_at?: string;
          season: number;
          source: string;
          week: number;
        };
        Update: {
          board?: NonNullable<Json>;
          format_config_id?: string;
          projection_source?: string;
          saved_at?: string;
          season?: number;
          source?: string;
          week?: number;
        };
        Relationships: [
          {
            foreignKeyName: "waiver_wire_boards_format_config_id_fkey";
            columns: ["format_config_id"];
            isOneToOne: false;
            referencedRelation: "format_configs";
            referencedColumns: ["id"];
          },
        ];
      };
      would_you_rather_discord_polls: {
        Row: {
          answer_id_a: number | null;
          answer_id_b: number | null;
          closes_at: string;
          discord_channel_id: string | null;
          discord_message_id: string | null;
          error: string | null;
          id: string;
          ingested_votes_a: number | null;
          ingested_votes_b: number | null;
          metadata: Json | null;
          posted_at: string;
          results_ingested_at: string | null;
          route_key: string;
          slot_key: string | null;
          status: string;
          trade_id: string;
          voters_resolved: boolean;
          webhook_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          answer_id_a?: number | null;
          answer_id_b?: number | null;
          closes_at: string;
          discord_channel_id?: string | null;
          discord_message_id?: string | null;
          error?: string | null;
          id?: string;
          ingested_votes_a?: number | null;
          ingested_votes_b?: number | null;
          metadata?: Json | null;
          posted_at?: string;
          results_ingested_at?: string | null;
          route_key?: string;
          slot_key?: string | null;
          status?: string;
          trade_id: string;
          voters_resolved?: boolean;
          webhook_id?: string | null;
        };
        Update: {
          answer_id_a?: number | null;
          answer_id_b?: number | null;
          closes_at?: string;
          discord_channel_id?: string | null;
          discord_message_id?: string | null;
          error?: string | null;
          id?: string;
          ingested_votes_a?: number | null;
          ingested_votes_b?: number | null;
          metadata?: Json | null;
          posted_at?: string;
          results_ingested_at?: string | null;
          route_key?: string;
          slot_key?: string | null;
          status?: string;
          trade_id?: string;
          voters_resolved?: boolean;
          webhook_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "would_you_rather_discord_polls_trade_id_fkey";
            columns: ["trade_id"];
            isOneToOne: false;
            referencedRelation: "would_you_rather_trades";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "would_you_rather_discord_polls_webhook_id_fkey";
            columns: ["webhook_id"];
            isOneToOne: false;
            referencedRelation: "discord_webhooks";
            referencedColumns: ["id"];
          },
        ];
      };
      would_you_rather_discord_votes: {
        Row: {
          created_at: string;
          discord_user_id: string;
          id: string;
          poll_id: string;
          side: string;
          trade_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          discord_user_id: string;
          id?: string;
          poll_id: string;
          side: string;
          trade_id: string;
        };
        Update: {
          created_at?: string;
          discord_user_id?: string;
          id?: string;
          poll_id?: string;
          side?: string;
          trade_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "would_you_rather_discord_votes_poll_id_fkey";
            columns: ["poll_id"];
            isOneToOne: false;
            referencedRelation: "would_you_rather_discord_polls";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "would_you_rather_discord_votes_trade_id_fkey";
            columns: ["trade_id"];
            isOneToOne: false;
            referencedRelation: "would_you_rather_trades";
            referencedColumns: ["id"];
          },
        ];
      };
      would_you_rather_settings: {
        Row: {
          created_at: string;
          id: string;
          settings: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          settings: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          settings?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      would_you_rather_trades: {
        Row: {
          added_at: string;
          discord_identity_gap: boolean;
          discord_posted_at: string | null;
          discord_votes_a: number;
          discord_votes_b: number;
          graded: Json | null;
          graded_at: string | null;
          id: string;
          is_startup: boolean;
          last_served_at: string | null;
          league_category: string | null;
          league_id: string;
          season: number | null;
          served_count: number;
          side_a_asset_count: number;
          side_a_roster_id: number;
          side_b_asset_count: number;
          side_b_roster_id: number;
          sleeper_transaction_id: string;
          status: string;
          transaction_id: string;
          votes_a: number;
          votes_b: number;
          week: number | null;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          discord_identity_gap?: boolean;
          discord_posted_at?: string | null;
          discord_votes_a?: number;
          discord_votes_b?: number;
          graded?: Json | null;
          graded_at?: string | null;
          id?: string;
          is_startup?: boolean;
          last_served_at?: string | null;
          league_category?: string | null;
          league_id: string;
          season?: number | null;
          served_count?: number;
          side_a_asset_count?: number;
          side_a_roster_id: number;
          side_b_asset_count?: number;
          side_b_roster_id: number;
          sleeper_transaction_id: string;
          status?: string;
          transaction_id: string;
          votes_a?: number;
          votes_b?: number;
          week?: number | null;
        };
        Update: {
          added_at?: string;
          discord_identity_gap?: boolean;
          discord_posted_at?: string | null;
          discord_votes_a?: number;
          discord_votes_b?: number;
          graded?: Json | null;
          graded_at?: string | null;
          id?: string;
          is_startup?: boolean;
          last_served_at?: string | null;
          league_category?: string | null;
          league_id?: string;
          season?: number | null;
          served_count?: number;
          side_a_asset_count?: number;
          side_a_roster_id?: number;
          side_b_asset_count?: number;
          side_b_roster_id?: number;
          sleeper_transaction_id?: string;
          status?: string;
          transaction_id?: string;
          votes_a?: number;
          votes_b?: number;
          week?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "would_you_rather_trades_league_id_fkey";
            columns: ["league_id"];
            isOneToOne: false;
            referencedRelation: "leagues";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "would_you_rather_trades_transaction_id_fkey";
            columns: ["transaction_id"];
            isOneToOne: true;
            referencedRelation: "league_transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      would_you_rather_votes: {
        Row: {
          actor_key: string | null;
          created_at: string;
          guest_id: string | null;
          id: string;
          side: string;
          trade_id: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_key?: string | null;
          created_at?: string;
          guest_id?: string | null;
          id?: string;
          side: string;
          trade_id: string;
          user_id?: string | null;
        };
        Update: {
          actor_key?: string | null;
          created_at?: string;
          guest_id?: string | null;
          id?: string;
          side?: string;
          trade_id?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "would_you_rather_votes_trade_id_fkey";
            columns: ["trade_id"];
            isOneToOne: false;
            referencedRelation: "would_you_rather_trades";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      draft_value_board_formats: {
        Row: {
          format_slug: string | null;
          season: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      player_market_latest_view: {
        Row: {
          adp: Json | null;
          created_at: string | null;
          id: string | null;
          metadata: Json | null;
          player_id: string | null;
          projected_pts_half_ppr: number | null;
          projected_pts_ppr: number | null;
          projected_pts_std: number | null;
          season: number | null;
          season_type: string | null;
          sleeper_player_id: string | null;
          snapshot_date: string | null;
          source: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "player_market_snapshots_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      user_draft_tracker_pick_counts: {
        Row: {
          my_pick_count: number | null;
          pick_count: number | null;
          tracker_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      account_emails: {
        Args: { p_user_ids: string[] };
        Returns: {
          email: string;
          user_id: string;
        }[];
      };
      account_has_password: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      account_is_active: { Args: Record<PropertyKey, never>; Returns: boolean };
      activate_beacon_reference: {
        Args: { p_min_shared?: number; p_version_id: string };
        Returns: undefined;
      };
      add_account_league_activity: {
        Args: { p_batch: Json };
        Returns: undefined;
      };
      backfill_account_signup_records: {
        Args: { p_limit?: number; p_user_ids?: string[] };
        Returns: number;
      };
      bb_claim_jobs: {
        Args: { p_job_types?: string[]; p_limit: number };
        Returns: {
          attempts: number;
          created_at: string;
          id: string;
          job_type: string;
          last_error: string | null;
          payload: NonNullable<Json>;
          run_after: string;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "beacon_brief_queue";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      bb_player_match_candidates: {
        Args: { p_limit?: number; p_name: string; p_threshold?: number };
        Returns: {
          full_name: string;
          id: string;
          pos: string;
          sim: number;
          status: string;
          team: string;
        }[];
      };
      cast_would_you_rather_guest_vote: {
        Args: {
          p_actor_key: string;
          p_guest_id: string;
          p_limit: number;
          p_side: string;
          p_trade_id: string;
        };
        Returns: Json;
      };
      claim_faab_prior_lease: { Args: { p_seconds: number }; Returns: string };
      claim_league_sync_jobs: {
        Args: { p_limit: number };
        Returns: {
          attempts: number;
          created_at: string;
          duration_ms: number | null;
          finished_at: string | null;
          id: string;
          job_kind: string;
          last_error: string | null;
          league_name: string | null;
          manager_run_id: string | null;
          request_id: string | null;
          run_after: string;
          sleeper_calls: number | null;
          sleeper_league_id: string;
          status: string;
          updated_at: string;
          user_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "league_sync_jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_on_the_clock_sync: {
        Args: {
          p_cooldown_seconds?: number;
          p_draft_id: string;
          p_league_id: string;
          p_lock_seconds?: number;
          p_season: string;
        };
        Returns: {
          claimed: boolean;
          cooldown_remaining_seconds: number;
          last_synced_at: string;
          lock_token: string;
          locked_by_other: boolean;
        }[];
      };
      cleanup_on_the_clock_cache: {
        Args: { p_projection_retention_hours?: number };
        Returns: Json;
      };
      cleanup_on_the_clock_rate_limits: {
        Args: { p_max_age_hours?: number };
        Returns: number;
      };
      cleanup_rate_limit_hits: {
        Args: { p_max_age_hours?: number };
        Returns: number;
      };
      clear_sleeper_account: {
        Args: { p_user_id: string };
        Returns: undefined;
      };
      complete_on_the_clock_sync: {
        Args: {
          p_draft_id: string;
          p_pick_count: number;
          p_status?: string;
          p_token?: string;
        };
        Returns: undefined;
      };
      complete_signal_scout_round: {
        Args: {
          p_burned_out_at: string;
          p_expected_hints: number;
          p_expected_score: number;
          p_expected_wrong_guesses: number;
          p_game_date: string;
          p_guess_number: number;
          p_guessed_player_id: string;
          p_round_id: string;
          p_score_available: number;
          p_score_awarded: number;
          p_status: string;
          p_wrong_guess_count: number;
        };
        Returns: {
          burned_out_at: string | null;
          completed_at: string | null;
          game_date: string;
          guest_id: string | null;
          hints_used: number;
          id: string;
          ip_hash: string | null;
          score_available: number;
          score_awarded: number;
          settings_snapshot: NonNullable<Json>;
          started_at: string;
          status: string;
          target_player_id: string;
          tier_purchases: NonNullable<Json>;
          user_id: string | null;
          wrong_guess_count: number;
        }[];
        SetofOptions: {
          from: "*";
          to: "signal_scout_rounds";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      create_ranking_board: {
        Args: {
          p_format_config_id: string;
          p_includes_defenders: boolean;
          p_left_off_player_ids: string[];
          p_limit: number;
          p_name: string;
          p_request_key: string;
          p_scope: string;
          p_seed_source_slug: string;
          p_user_id: string;
        };
        Returns: string;
      };
      enqueue_bulk_league_sync: {
        Args: {
          p_cooldown_seconds?: number;
          p_leagues: Json;
          p_user_id: string;
        };
        Returns: Json;
      };
      enqueue_manager_pulse_capture: {
        Args: { p_leagues: Json; p_max_leagues?: number; p_run_id: string };
        Returns: Json;
      };
      ensure_account_signup_record: {
        Args: {
          p_address_hash?: string;
          p_country?: string;
          p_email_disposable?: boolean;
          p_network_number?: number;
          p_seconds_to_submit?: number;
          p_trap_filled?: boolean;
          p_user_agent?: string;
          p_user_id: string;
        };
        Returns: undefined;
      };
      faab_prior_changed_leagues: {
        Args: {
          p_after: string;
          p_limit: number;
          p_seasons: number[];
          p_since: string;
        };
        Returns: string[];
      };
      find_player_trade_transactions: {
        Args: { p_limit?: number; p_sleeper_id: string };
        Returns: {
          adds: NonNullable<Json>;
          created_at: string;
          created_at_sleeper: string | null;
          draft_picks: NonNullable<Json>;
          drops: NonNullable<Json>;
          id: string;
          league_id: string;
          metadata: NonNullable<Json>;
          roster_ids: NonNullable<Json>;
          season: number | null;
          sleeper_transaction_id: string;
          status: string | null;
          type: string;
          updated_at: string;
          waiver_budget: NonNullable<Json>;
          week: number | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "league_transactions";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      get_my_active_sessions: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          id: string;
          ip: unknown;
          not_after: string;
          refreshed_at: string;
          updated_at: string;
          user_agent: string;
        }[];
      };
      get_player_positional_finishes: {
        Args: { p_player_id: string; p_seasons?: number[] };
        Returns: {
          finish: number;
          players_ranked: number;
          scoring: string;
          season: number;
          total_points: number;
        }[];
      };
      grant_comp_period: {
        Args: {
          p_ends_at: string;
          p_season_year: number;
          p_starts_at: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      grant_membership_period: {
        Args: {
          p_basis_count: number;
          p_basis_updated_at: string;
          p_ends_at: string;
          p_order_id: string;
          p_plan: string;
          p_replaces: string[];
          p_revoked_at: string;
          p_season_year: number;
          p_starts_at: string;
          p_subscription_id: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      latest_draft_pick_values: {
        Args: { p_format_ids: string[]; p_source: string };
        Returns: {
          captured_at: string;
          created_at: string;
          format_config_id: string;
          id: string;
          metadata: NonNullable<Json>;
          pick_position: string;
          round: number;
          season: number;
          source: string;
          value: number;
        }[];
        SetofOptions: {
          from: "*";
          to: "draft_pick_values";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      league_sync_tick: {
        Args: { p_holder: string; p_lease_seconds: number; p_limit: number };
        Returns: {
          job: Database["public"]["Tables"]["league_sync_jobs"]["Row"];
          pending_count: number;
        }[];
      };
      long_shot_complete_attempt: {
        Args: { p_attempt_id: string };
        Returns: {
          base_points: number;
          bonus_points: number;
          completed_at: string | null;
          current_position: number;
          game_date: string;
          id: string;
          mode: string;
          puzzle_id: string;
          settled_at: string | null;
          started_at: string;
          stats_recorded_at: string | null;
          status: string;
          timer_seconds: number | null;
          total_points: number;
          user_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "long_shot_attempts";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      long_shot_history_recompute: {
        Args: { p_since?: number };
        Returns: number;
      };
      long_shot_increment_tally: {
        Args: { p_player_id: string; p_prompt_id: string };
        Returns: undefined;
      };
      long_shot_insert_puzzle: {
        Args: {
          p_game_date: string;
          p_generated_by: string;
          p_model_version: number;
          p_prompt_count: number;
          p_prompts: Json;
          p_seed_salt: number;
          p_status: string;
        };
        Returns: string;
      };
      long_shot_record_completion: {
        Args: {
          p_attempt_id: string;
          p_best_day_points: number;
          p_best_streak: number;
          p_current_streak: number;
          p_days_played: number;
          p_first_completed_at: string;
          p_last_completed_date: string;
          p_long_shots: number;
          p_total_points: number;
          p_user_id: string;
        };
        Returns: boolean;
      };
      long_shot_settle_attempt: {
        Args: {
          p_attempt_id: string;
          p_bonus: number;
          p_lone_ids: string[];
          p_pay_stats: boolean;
        };
        Returns: boolean;
      };
      long_shot_trade_counts: {
        Args: { p_since: string };
        Returns: {
          league_count: number;
          sleeper_player_id: string;
        }[];
      };
      member_role_set: {
        Args: {
          p_actor: string;
          p_grant: boolean;
          p_role: string;
          p_user: string;
        };
        Returns: undefined;
      };
      mock_draft_change_pick: {
        Args: {
          p_actor_id: string;
          p_actor_name?: string;
          p_entry: Json;
          p_pick_no: number;
          p_room_id: string;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_claim_seat: {
        Args: {
          p_badge_label?: string;
          p_badge_role_name?: string;
          p_badge_style?: string;
          p_display_name: string;
          p_member_id: string;
          p_room_id: string;
          p_seat: number;
          p_team_name?: string;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_commit_pick: {
        Args: {
          p_actor_id?: string;
          p_actor_name?: string;
          p_actor_seat?: number;
          p_entry: Json;
          p_expected_pick_no: number;
          p_force?: boolean;
          p_made_by: string;
          p_room_id: string;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_create_room: {
        Args: {
          p_cpu_plans: string[];
          p_max_open: number;
          p_owner_id: string;
          p_settings: Json;
          p_share_code: string;
        };
        Returns: string;
      };
      mock_draft_delete_room: {
        Args: { p_room_id: string };
        Returns: {
          removed_messages: number;
          removed_name: string;
          removed_picks: number;
          removed_reports: number;
          removed_seats: number;
          removed_share_code: string;
        }[];
      };
      mock_draft_edit_lobby: {
        Args: {
          p_actor_id: string;
          p_actor_name?: string;
          p_room_id: string;
          p_settings: Json;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_edit_seat: {
        Args: {
          p_actor_id: string;
          p_actor_name?: string;
          p_changes: Json;
          p_room_id: string;
          p_seat: number;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_heartbeat: {
        Args: { p_member_id: string; p_room_id: string };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_int_chat_closes_at: {
        Args: {
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      mock_draft_int_clock_ms: {
        Args: {
          p_pick_no: number;
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: number;
      };
      mock_draft_int_entry_id: {
        Args: { p_class_year: number; p_player_id: string };
        Returns: string;
      };
      mock_draft_int_entry_refusal: {
        Args: {
          p_entry: Json;
          p_except_pick?: number;
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      mock_draft_int_hand_over: {
        Args: {
          p_actor_id: string;
          p_actor_name: string;
          p_options: Json;
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      mock_draft_int_is_owner: {
        Args: {
          p_actor_id: string;
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: boolean;
      };
      mock_draft_int_is_removed: {
        Args: { p_member_id: string; p_room_id: string };
        Returns: boolean;
      };
      mock_draft_int_last_pick: {
        Args: { p_room_id: string };
        Returns: number;
      };
      mock_draft_int_lock_room: {
        Args: { p_room_id: string };
        Returns: {
          chat: boolean;
          closed_at: string | null;
          completed_at: string | null;
          cpu_autopick: boolean;
          cpu_pick_speed_seconds: number;
          cpu_weights: Json | null;
          created_at: string;
          created_by: string | null;
          current_pick_no: number | null;
          draft_kind: string;
          draft_order: string;
          format_slug: string;
          id: string;
          last_activity_at: string;
          lease_expires_at: string | null;
          lease_token: string | null;
          lineup: NonNullable<Json>;
          name: string;
          owner_id: string | null;
          paused_remaining_ms: number | null;
          pick_deadline_at: string | null;
          pick_seq: number;
          pick_timer_seconds: number | null;
          projection_source: string | null;
          results: Json | null;
          rookie_class_year: number | null;
          rookie_pick_values: number[] | null;
          rookie_picks: boolean;
          rookie_rounds: number;
          rounds: number;
          seat_order: string;
          share_code: string;
          started_at: string | null;
          status: string;
          teams: number;
          updated_at: string;
          version: number;
          watch: string;
        };
        SetofOptions: {
          from: "*";
          to: "mock_draft_rooms";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_int_log: {
        Args: {
          p_action: string;
          p_actor_id: string;
          p_detail?: Json;
          p_room_id: string;
        };
        Returns: undefined;
      };
      mock_draft_int_move_seats: {
        Args: { p_from: number[]; p_room_id: string };
        Returns: undefined;
      };
      mock_draft_int_next_pick: {
        Args: {
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: number;
      };
      mock_draft_int_pause: {
        Args: {
          p_actor_id: string;
          p_actor_name: string;
          p_automatic?: boolean;
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: undefined;
      };
      mock_draft_int_refusal: {
        Args: {
          p_allowed: string[];
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      mock_draft_int_restart_clock: {
        Args: { p_room_id: string };
        Returns: undefined;
      };
      mock_draft_int_result: {
        Args: { p_room_id: string; p_status: string };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_int_resume: {
        Args: {
          p_actor_id: string;
          p_actor_name: string;
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      mock_draft_int_seat_clock: {
        Args: { p_actor_name: string; p_room_id: string; p_seat: number };
        Returns: undefined;
      };
      mock_draft_int_seat_for_pick: {
        Args: { p_order: string; p_pick_no: number; p_teams: number };
        Returns: number;
      };
      mock_draft_int_send: {
        Args: { p_event: string; p_payload: Json; p_room_id: string };
        Returns: undefined;
      };
      mock_draft_int_send_seat: {
        Args: {
          p_action: string;
          p_actor_name?: string;
          p_room_id: string;
          p_seat: number;
        };
        Returns: undefined;
      };
      mock_draft_int_send_state: {
        Args: {
          p_actor_name?: string;
          p_automatic?: boolean;
          p_new_owner_seat?: number;
          p_room_id: string;
          p_settings?: Json;
        };
        Returns: undefined;
      };
      mock_draft_int_settings: {
        Args: {
          p_actor_id: string;
          p_actor_name: string;
          p_options: Json;
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      mock_draft_int_start: {
        Args: {
          p_actor_id: string;
          p_actor_name: string;
          p_options: Json;
          p_room: Omit<
            Database["public"]["Tables"]["mock_draft_rooms"]["Row"],
            Database["public"]["Tables"]["mock_draft_rooms"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      mock_draft_order_seats: {
        Args: {
          p_actor_id: string;
          p_actor_name?: string;
          p_from: number[];
          p_room_id: string;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_post_message: {
        Args: {
          p_badge_label?: string;
          p_badge_role_name?: string;
          p_badge_style?: string;
          p_body: string;
          p_message_id: string;
          p_room_id: string;
          p_sender_id?: string;
          p_sender_name?: string;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_remove_message: {
        Args: { p_actor_id: string; p_message_id: string; p_room_id: string };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_remove_picks: {
        Args: {
          p_action: string;
          p_actor_id: string;
          p_actor_name?: string;
          p_pick_no: number;
          p_room_id: string;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_set_autopick: {
        Args: {
          p_action: string;
          p_actor_id: string;
          p_actor_name?: string;
          p_autopick: boolean;
          p_room_id: string;
          p_seat: number;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_set_mute: {
        Args: {
          p_actor_id: string;
          p_member_key?: string;
          p_message_id: string;
          p_muted: boolean;
          p_room_id: string;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_set_state: {
        Args: {
          p_action: string;
          p_actor_id?: string;
          p_actor_name?: string;
          p_automatic?: boolean;
          p_options?: Json;
          p_room_id: string;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mock_draft_topic_open: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      mock_draft_vacate_seat: {
        Args: {
          p_action: string;
          p_actor_id: string;
          p_actor_name?: string;
          p_expected_member_id?: string;
          p_room_id: string;
          p_seat: number;
        };
        Returns: Database["public"]["CompositeTypes"]["mock_draft_result"];
        SetofOptions: {
          from: "*";
          to: "mock_draft_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      move_source: {
        Args: { move_up: boolean; target_slug: string };
        Returns: undefined;
      };
      order_customer_identities: {
        Args: { p_user_ids: string[] };
        Returns: {
          created_at: string;
          email: string;
          meta_display_name: string;
          user_id: string;
        }[];
      };
      rebuild_player_roster_exposure: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      rebuild_positional_finishes: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      record_account_login: {
        Args: {
          p_address_hash?: string;
          p_country?: string;
          p_method: string;
          p_network_number?: number;
          p_user_agent?: string;
          p_user_id: string;
        };
        Returns: undefined;
      };
      record_league_view_refusal: {
        Args: {
          p_audience: string;
          p_count?: number;
          p_reason: string;
          p_sleeper_league_id: string;
        };
        Returns: undefined;
      };
      refresh_player_roster_rates: {
        Args: { p_season: number };
        Returns: number;
      };
      release_faab_prior_lease: {
        Args: { p_token: string };
        Returns: undefined;
      };
      release_league_sync: {
        Args: { p_actor_key: string };
        Returns: undefined;
      };
      release_league_sync_claim: {
        Args: { p_actor_key: string; p_claimed_at: string };
        Returns: undefined;
      };
      release_league_sync_lease: {
        Args: { p_holder: string };
        Returns: undefined;
      };
      release_mock_draft_lease: {
        Args: { p_room_id: string; p_token: string };
        Returns: boolean;
      };
      release_on_the_clock_sync: {
        Args: { p_draft_id: string; p_token?: string };
        Returns: undefined;
      };
      replace_community_rankings: {
        Args: { p_format: Json; p_format_config_id: string; p_rows: Json };
        Returns: number;
      };
      replace_ranking_board: {
        Args: {
          p_board_id: string;
          p_format_config_id: string;
          p_player_ids: string[];
          p_seed_source_slug: string;
          p_tier_breaks: number[];
        };
        Returns: undefined;
      };
      reset_sleeper_account: {
        Args: { p_admin_id: string; p_clear: boolean; p_user_id: string };
        Returns: boolean;
      };
      role_create: {
        Args: {
          p_actor: string;
          p_badge_label: string;
          p_badge_style: string;
          p_description: string;
          p_name: string;
          p_permissions: string[];
          p_slug: string;
          p_sort_order: number;
        };
        Returns: string;
      };
      role_delete: {
        Args: { p_actor: string; p_confirmed_members: number; p_role: string };
        Returns: number;
      };
      role_update: {
        Args: {
          p_actor: string;
          p_badge_label: string;
          p_badge_style: string;
          p_description: string;
          p_name: string;
          p_permissions: string[];
          p_role: string;
          p_slug: string;
          p_sort_order: number;
        };
        Returns: undefined;
      };
      save_sleeper_account: {
        Args: {
          p_avatar: string;
          p_confirmed_id: string;
          p_display_name: string;
          p_mode: string;
          p_sleeper_user_id: string;
          p_user_id: string;
          p_username: string;
        };
        Returns: Json;
      };
      search_order_customers: {
        Args: { p_limit?: number; p_query: string };
        Returns: {
          email: string;
          user_id: string;
        }[];
      };
      set_account_suspension: {
        Args: {
          p_admin_id: string;
          p_reason: string;
          p_suspend: boolean;
          p_user_id: string;
        };
        Returns: boolean;
      };
      set_default_source: { Args: { target_slug: string }; Returns: undefined };
      show_limit: { Args: Record<PropertyKey, never>; Returns: number };
      show_trgm: { Args: { "": string }; Returns: string[] };
      try_acquire_league_sync_lease: {
        Args: { p_holder: string; p_seconds: number };
        Returns: boolean;
      };
      try_acquire_mock_draft_lease: {
        Args: { p_room_id: string; p_seconds?: number; p_token?: string };
        Returns: string;
      };
      try_claim_donation_receipt: {
        Args: {
          p_max_attempts?: number;
          p_session_id: string;
          p_stale_seconds?: number;
        };
        Returns: boolean;
      };
      try_claim_league_refresh: {
        Args: {
          p_league_id: string;
          p_triggered_via: string;
          p_user_id: string;
          p_window_seconds?: number;
        };
        Returns: boolean;
      };
      try_claim_league_sync: {
        Args: {
          p_actor_key: string;
          p_cooldown_seconds?: number;
          p_lease_seconds?: number;
          p_sleeper_league_id: string;
        };
        Returns: Json;
      };
      try_claim_manager_pulse: {
        Args: {
          p_budget_window_seconds?: number;
          p_league_budget: number;
          p_leagues_requested: number;
          p_season_from: number;
          p_season_to: number;
          p_sleeper_handle: string;
          p_sleeper_user_id: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      try_claim_on_the_clock_ip_budget: {
        Args: {
          p_ip_key: string;
          p_max_requests: number;
          p_window_seconds: number;
        };
        Returns: boolean;
      };
      try_claim_on_the_clock_lookup: {
        Args: { p_ip: string; p_username: string; p_window_seconds?: number };
        Returns: boolean;
      };
      try_claim_rate_limit: {
        Args: {
          p_bucket: string;
          p_key: string;
          p_max_requests: number;
          p_window_seconds: number;
        };
        Returns: boolean;
      };
      try_claim_signal_scout_action: {
        Args: {
          p_action: string;
          p_game_date: string;
          p_identity_key: string;
          p_window_seconds?: number;
        };
        Returns: boolean;
      };
      try_mark_order_paid: {
        Args: {
          p_livemode?: boolean;
          p_order_id: string;
          p_paid_at?: string;
          p_paid_via: string;
          p_payment_intent_id?: string;
          p_reference?: string;
        };
        Returns: boolean;
      };
      try_start_signal_scout_guest_round: {
        Args: {
          p_game_date: string;
          p_guest_id: string;
          p_ip_hash: string;
          p_limit: number;
        };
        Returns: boolean;
      };
      waiver_budget_spread: {
        Args: { p_season: number };
        Returns: {
          budget: number;
          leagues: number;
        }[];
      };
      waiver_claim_market:
        | {
            Args: { p_from_week: number; p_season: number; p_to_week: number };
            Returns: {
              auctions: number;
              avg_bidders: number;
              contested_share: number;
              latest_week: number;
              leagues: number;
              p25: number;
              p50: number;
              p75: number;
              p90: number;
              sleeper_player_id: string;
            }[];
          }
        | {
            Args: {
              p_from_week: number;
              p_league_kind: string;
              p_season: number;
              p_to_week: number;
            };
            Returns: {
              auctions: number;
              avg_bidders: number;
              contested_share: number;
              latest_week: number;
              leagues: number;
              p25: number;
              p50: number;
              p75: number;
              p90: number;
              sleeper_player_id: string;
            }[];
          };
      waiver_pickup_counts: {
        Args: { p_league_ids: string[]; p_season: number };
        Returns: Json;
      };
      write_on_the_clock_picks: {
        Args: {
          p_draft_id: string;
          p_highest_pick_no: number;
          p_picks: Json;
          p_token: string;
        };
        Returns: boolean;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      mock_draft_result: {
        status: string | null;
        version: number | null;
        room_status: string | null;
        current_pick_no: number | null;
        deadline_at: string | null;
        paused_remaining_ms: number | null;
        pick_no: number | null;
        seq: number | null;
        picked_at: string | null;
        seat: number | null;
        member_key: string | null;
      };
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
