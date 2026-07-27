export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      admin_users: {
        Row: {
          created_at: string;
          role: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          role?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      article_reading_cache: {
        Row: {
          byline: string | null;
          content_html: string | null;
          content_text: string | null;
          created_at: string;
          error: string | null;
          excerpt: string | null;
          fetched_at: string;
          id: string;
          lang: string | null;
          next_retry_at: string | null;
          sent_item_id: string | null;
          status: string;
          title: string;
          translated: boolean;
          translation_attempts: number;
          updated_at: string;
          url: string;
        };
        Insert: {
          byline?: string | null;
          content_html?: string | null;
          content_text?: string | null;
          created_at?: string;
          error?: string | null;
          excerpt?: string | null;
          fetched_at?: string;
          id?: string;
          lang?: string | null;
          next_retry_at?: string | null;
          sent_item_id?: string | null;
          status?: string;
          title: string;
          translated?: boolean;
          translation_attempts?: number;
          updated_at?: string;
          url: string;
        };
        Update: {
          byline?: string | null;
          content_html?: string | null;
          content_text?: string | null;
          created_at?: string;
          error?: string | null;
          excerpt?: string | null;
          fetched_at?: string;
          id?: string;
          lang?: string | null;
          next_retry_at?: string | null;
          sent_item_id?: string | null;
          status?: string;
          title?: string;
          translated?: boolean;
          translation_attempts?: number;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "article_reading_cache_sent_item_id_fkey";
            columns: ["sent_item_id"];
            isOneToOne: true;
            referencedRelation: "sent_items";
            referencedColumns: ["id"];
          },
        ];
      };
      circuit_breaker_status: {
        Row: {
          last_error_code: number | null;
          last_error_summary: string | null;
          last_success_at: string | null;
          open_until: string | null;
          opened_at: string | null;
          probe_after: string | null;
          provider: string;
          state: string;
        };
        Insert: {
          last_error_code?: number | null;
          last_error_summary?: string | null;
          last_success_at?: string | null;
          open_until?: string | null;
          opened_at?: string | null;
          probe_after?: string | null;
          provider: string;
          state?: string;
        };
        Update: {
          last_error_code?: number | null;
          last_error_summary?: string | null;
          last_success_at?: string | null;
          open_until?: string | null;
          opened_at?: string | null;
          probe_after?: string | null;
          provider?: string;
          state?: string;
        };
        Relationships: [];
      };
      daily_digests: {
        Row: {
          created_at: string;
          digest_date: string;
          generated_at: string;
          highlights: Json;
          id: string;
          model: string | null;
          summary: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          digest_date: string;
          generated_at?: string;
          highlights?: Json;
          id?: string;
          model?: string | null;
          summary: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          digest_date?: string;
          generated_at?: string;
          highlights?: Json;
          id?: string;
          model?: string | null;
          summary?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      delivery_logs: {
        Row: {
          channel: string;
          created_at: string;
          delivery_type: string;
          digest_id: string | null;
          error: string | null;
          id: string;
          keyword_id: string | null;
          metadata: Json;
          recipient: string | null;
          sent_item_id: string | null;
          status: string;
          user_id: string | null;
        };
        Insert: {
          channel: string;
          created_at?: string;
          delivery_type: string;
          digest_id?: string | null;
          error?: string | null;
          id?: string;
          keyword_id?: string | null;
          metadata?: Json;
          recipient?: string | null;
          sent_item_id?: string | null;
          status?: string;
          user_id?: string | null;
        };
        Update: {
          channel?: string;
          created_at?: string;
          delivery_type?: string;
          digest_id?: string | null;
          error?: string | null;
          id?: string;
          keyword_id?: string | null;
          metadata?: Json;
          recipient?: string | null;
          sent_item_id?: string | null;
          status?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_logs_digest_id_fkey";
            columns: ["digest_id"];
            isOneToOne: false;
            referencedRelation: "daily_digests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "delivery_logs_keyword_id_fkey";
            columns: ["keyword_id"];
            isOneToOne: false;
            referencedRelation: "user_alert_keywords";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "delivery_logs_sent_item_id_fkey";
            columns: ["sent_item_id"];
            isOneToOne: false;
            referencedRelation: "sent_items";
            referencedColumns: ["id"];
          },
        ];
      };
      delivery_outbox: {
        Row: {
          attempts: number;
          available_at: string;
          channel: string;
          claimed_at: string | null;
          claimed_by: string | null;
          completed_at: string | null;
          created_at: string;
          id: string;
          idempotency_key: string;
          last_error: string | null;
          max_attempts: number;
          payload: Json;
          result: Json | null;
          run_id: string | null;
          sent_at: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          attempts?: number;
          available_at?: string;
          channel: string;
          claimed_at?: string | null;
          claimed_by?: string | null;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          last_error?: string | null;
          max_attempts?: number;
          payload: Json;
          result?: Json | null;
          run_id?: string | null;
          sent_at?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          available_at?: string;
          channel?: string;
          claimed_at?: string | null;
          claimed_by?: string | null;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          last_error?: string | null;
          max_attempts?: number;
          payload?: Json;
          result?: Json | null;
          run_id?: string | null;
          sent_at?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_outbox_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "pipeline_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      edge_spike_runs: {
        Row: {
          ai_model: string | null;
          ai_provider: string | null;
          ai_summary: string | null;
          canonical_url: string | null;
          completed_at: string | null;
          created_at: string;
          error_message: string | null;
          error_stage: string | null;
          extracted_title: string | null;
          extracted_word_count: number | null;
          feed_url: string;
          id: string;
          memory_end: Json | null;
          memory_start: Json | null;
          rss_item_url: string | null;
          rss_title: string | null;
          stage_durations_ms: Json;
          started_at: string;
          status: string;
          storage_bucket: string | null;
          storage_bytes: number | null;
          storage_content_type: string | null;
          storage_path: string | null;
          wall_time_ms: number | null;
        };
        Insert: {
          ai_model?: string | null;
          ai_provider?: string | null;
          ai_summary?: string | null;
          canonical_url?: string | null;
          completed_at?: string | null;
          created_at?: string;
          error_message?: string | null;
          error_stage?: string | null;
          extracted_title?: string | null;
          extracted_word_count?: number | null;
          feed_url: string;
          id?: string;
          memory_end?: Json | null;
          memory_start?: Json | null;
          rss_item_url?: string | null;
          rss_title?: string | null;
          stage_durations_ms?: Json;
          started_at?: string;
          status?: string;
          storage_bucket?: string | null;
          storage_bytes?: number | null;
          storage_content_type?: string | null;
          storage_path?: string | null;
          wall_time_ms?: number | null;
        };
        Update: {
          ai_model?: string | null;
          ai_provider?: string | null;
          ai_summary?: string | null;
          canonical_url?: string | null;
          completed_at?: string | null;
          created_at?: string;
          error_message?: string | null;
          error_stage?: string | null;
          extracted_title?: string | null;
          extracted_word_count?: number | null;
          feed_url?: string;
          id?: string;
          memory_end?: Json | null;
          memory_start?: Json | null;
          rss_item_url?: string | null;
          rss_title?: string | null;
          stage_durations_ms?: Json;
          started_at?: string;
          status?: string;
          storage_bucket?: string | null;
          storage_bytes?: number | null;
          storage_content_type?: string | null;
          storage_path?: string | null;
          wall_time_ms?: number | null;
        };
        Relationships: [];
      };
      editorial_article_revisions: {
        Row: {
          article_id: string;
          change_summary: string;
          created_at: string;
          created_by: string | null;
          id: string;
          key_slot: string | null;
          model: string | null;
          revision_number: number;
          snapshot: Json;
        };
        Insert: {
          article_id: string;
          change_summary: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key_slot?: string | null;
          model?: string | null;
          revision_number: number;
          snapshot: Json;
        };
        Update: {
          article_id?: string;
          change_summary?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key_slot?: string | null;
          model?: string | null;
          revision_number?: number;
          snapshot?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "editorial_article_revisions_article_id_fkey";
            columns: ["article_id"];
            isOneToOne: false;
            referencedRelation: "editorial_articles";
            referencedColumns: ["id"];
          },
        ];
      };
      editorial_article_sources: {
        Row: {
          article_id: string;
          position: number;
          source_id: string;
        };
        Insert: {
          article_id: string;
          position?: number;
          source_id: string;
        };
        Update: {
          article_id?: string;
          position?: number;
          source_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "editorial_article_sources_article_id_fkey";
            columns: ["article_id"];
            isOneToOne: false;
            referencedRelation: "editorial_articles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "editorial_article_sources_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "editorial_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      editorial_articles: {
        Row: {
          ai_key_slot: string | null;
          ai_model: string | null;
          approved_by: string | null;
          body: string;
          byline: string;
          category: string;
          channel: string;
          conversation_id: string | null;
          country: string | null;
          created_at: string;
          created_by: string | null;
          current_revision: number;
          featured_media_id: string | null;
          generation_run_id: string | null;
          id: string;
          image_attribution: string | null;
          image_license: string | null;
          image_provider: string | null;
          image_query: string | null;
          image_source_url: string | null;
          image_url: string | null;
          keywords: string[];
          last_error: string | null;
          origin_type: string;
          projection_id: string | null;
          projection_table: string | null;
          publish_idempotency_key: string | null;
          published_at: string | null;
          published_by: string | null;
          scheduled_at: string | null;
          seo_description: string;
          seo_title: string;
          slug: string;
          status: string;
          submitted_by: string | null;
          summary: string;
          title: string;
          tone: string;
          updated_at: string;
          updated_by: string | null;
          warnings: string[];
        };
        Insert: {
          ai_key_slot?: string | null;
          ai_model?: string | null;
          approved_by?: string | null;
          body: string;
          byline?: string;
          category?: string;
          channel: string;
          conversation_id?: string | null;
          country?: string | null;
          created_at?: string;
          created_by?: string | null;
          current_revision?: number;
          featured_media_id?: string | null;
          generation_run_id?: string | null;
          id?: string;
          image_attribution?: string | null;
          image_license?: string | null;
          image_provider?: string | null;
          image_query?: string | null;
          image_source_url?: string | null;
          image_url?: string | null;
          keywords?: string[];
          last_error?: string | null;
          origin_type?: string;
          projection_id?: string | null;
          projection_table?: string | null;
          publish_idempotency_key?: string | null;
          published_at?: string | null;
          published_by?: string | null;
          scheduled_at?: string | null;
          seo_description: string;
          seo_title: string;
          slug: string;
          status?: string;
          submitted_by?: string | null;
          summary: string;
          title: string;
          tone?: string;
          updated_at?: string;
          updated_by?: string | null;
          warnings?: string[];
        };
        Update: {
          ai_key_slot?: string | null;
          ai_model?: string | null;
          approved_by?: string | null;
          body?: string;
          byline?: string;
          category?: string;
          channel?: string;
          conversation_id?: string | null;
          country?: string | null;
          created_at?: string;
          created_by?: string | null;
          current_revision?: number;
          featured_media_id?: string | null;
          generation_run_id?: string | null;
          id?: string;
          image_attribution?: string | null;
          image_license?: string | null;
          image_provider?: string | null;
          image_query?: string | null;
          image_source_url?: string | null;
          image_url?: string | null;
          keywords?: string[];
          last_error?: string | null;
          origin_type?: string;
          projection_id?: string | null;
          projection_table?: string | null;
          publish_idempotency_key?: string | null;
          published_at?: string | null;
          published_by?: string | null;
          scheduled_at?: string | null;
          seo_description?: string;
          seo_title?: string;
          slug?: string;
          status?: string;
          submitted_by?: string | null;
          summary?: string;
          title?: string;
          tone?: string;
          updated_at?: string;
          updated_by?: string | null;
          warnings?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "editorial_articles_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "editorial_conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "editorial_articles_featured_media_id_fkey";
            columns: ["featured_media_id"];
            isOneToOne: false;
            referencedRelation: "editorial_media";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "editorial_articles_generation_run_id_fkey";
            columns: ["generation_run_id"];
            isOneToOne: false;
            referencedRelation: "editorial_generation_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      editorial_attachments: {
        Row: {
          analysis: string | null;
          analysis_key_slot: string | null;
          analysis_model: string | null;
          bucket: string;
          byte_size: number;
          conversation_id: string;
          created_at: string;
          created_by: string | null;
          file_name: string;
          id: string;
          message_id: string | null;
          mime_type: string;
          object_path: string;
        };
        Insert: {
          analysis?: string | null;
          analysis_key_slot?: string | null;
          analysis_model?: string | null;
          bucket?: string;
          byte_size: number;
          conversation_id: string;
          created_at?: string;
          created_by?: string | null;
          file_name: string;
          id?: string;
          message_id?: string | null;
          mime_type: string;
          object_path: string;
        };
        Update: {
          analysis?: string | null;
          analysis_key_slot?: string | null;
          analysis_model?: string | null;
          bucket?: string;
          byte_size?: number;
          conversation_id?: string;
          created_at?: string;
          created_by?: string | null;
          file_name?: string;
          id?: string;
          message_id?: string | null;
          mime_type?: string;
          object_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: "editorial_attachments_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "editorial_conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "editorial_attachments_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "editorial_messages";
            referencedColumns: ["id"];
          },
        ];
      };
      editorial_audit_log: {
        Row: {
          action: string;
          actor_user_id: string | null;
          after_state: Json | null;
          before_state: Json | null;
          created_at: string;
          id: number;
          metadata: Json;
          request_id: string | null;
          resource_id: string | null;
          resource_type: string;
        };
        Insert: {
          action: string;
          actor_user_id?: string | null;
          after_state?: Json | null;
          before_state?: Json | null;
          created_at?: string;
          id?: never;
          metadata?: Json;
          request_id?: string | null;
          resource_id?: string | null;
          resource_type: string;
        };
        Update: {
          action?: string;
          actor_user_id?: string | null;
          after_state?: Json | null;
          before_state?: Json | null;
          created_at?: string;
          id?: never;
          metadata?: Json;
          request_id?: string | null;
          resource_id?: string | null;
          resource_type?: string;
        };
        Relationships: [];
      };
      editorial_backlog: {
        Row: {
          ai_model: string | null;
          article_body: string | null;
          article_status: string | null;
          article_summary: string | null;
          article_title: string | null;
          article_word_count: number | null;
          category: string | null;
          content_hash: string;
          country: string | null;
          created_at: string | null;
          enriched_at: string | null;
          enrichment_error: string | null;
          error_log: string | null;
          found_at: string | null;
          id: string;
          image_attribution: string | null;
          image_generated_at: string | null;
          image_keywords: string | null;
          image_provider: string | null;
          image_status: string | null;
          image_url: string | null;
          language: string | null;
          last_attempt_at: string | null;
          last_failure_reason: string | null;
          next_retry_at: string | null;
          provider: string | null;
          published_at: string | null;
          query: string | null;
          raw_metadata: Json | null;
          retry_count: number | null;
          seo_description: string | null;
          seo_title: string | null;
          signal_level: string | null;
          signal_reason: string | null;
          signal_score: number | null;
          slug: string | null;
          source: string | null;
          source_author: string | null;
          source_canonical_url: string | null;
          source_published_at: string | null;
          source_sent_item_id: string | null;
          source_word_count: number | null;
          summary: string | null;
          title: string | null;
          topic: string;
          url: string;
        };
        Insert: {
          ai_model?: string | null;
          article_body?: string | null;
          article_status?: string | null;
          article_summary?: string | null;
          article_title?: string | null;
          article_word_count?: number | null;
          category?: string | null;
          content_hash: string;
          country?: string | null;
          created_at?: string | null;
          enriched_at?: string | null;
          enrichment_error?: string | null;
          error_log?: string | null;
          found_at?: string | null;
          id?: string;
          image_attribution?: string | null;
          image_generated_at?: string | null;
          image_keywords?: string | null;
          image_provider?: string | null;
          image_status?: string | null;
          image_url?: string | null;
          language?: string | null;
          last_attempt_at?: string | null;
          last_failure_reason?: string | null;
          next_retry_at?: string | null;
          provider?: string | null;
          published_at?: string | null;
          query?: string | null;
          raw_metadata?: Json | null;
          retry_count?: number | null;
          seo_description?: string | null;
          seo_title?: string | null;
          signal_level?: string | null;
          signal_reason?: string | null;
          signal_score?: number | null;
          slug?: string | null;
          source?: string | null;
          source_author?: string | null;
          source_canonical_url?: string | null;
          source_published_at?: string | null;
          source_sent_item_id?: string | null;
          source_word_count?: number | null;
          summary?: string | null;
          title?: string | null;
          topic: string;
          url: string;
        };
        Update: {
          ai_model?: string | null;
          article_body?: string | null;
          article_status?: string | null;
          article_summary?: string | null;
          article_title?: string | null;
          article_word_count?: number | null;
          category?: string | null;
          content_hash?: string;
          country?: string | null;
          created_at?: string | null;
          enriched_at?: string | null;
          enrichment_error?: string | null;
          error_log?: string | null;
          found_at?: string | null;
          id?: string;
          image_attribution?: string | null;
          image_generated_at?: string | null;
          image_keywords?: string | null;
          image_provider?: string | null;
          image_status?: string | null;
          image_url?: string | null;
          language?: string | null;
          last_attempt_at?: string | null;
          last_failure_reason?: string | null;
          next_retry_at?: string | null;
          provider?: string | null;
          published_at?: string | null;
          query?: string | null;
          raw_metadata?: Json | null;
          retry_count?: number | null;
          seo_description?: string | null;
          seo_title?: string | null;
          signal_level?: string | null;
          signal_reason?: string | null;
          signal_score?: number | null;
          slug?: string | null;
          source?: string | null;
          source_author?: string | null;
          source_canonical_url?: string | null;
          source_published_at?: string | null;
          source_sent_item_id?: string | null;
          source_word_count?: number | null;
          summary?: string | null;
          title?: string | null;
          topic?: string;
          url?: string;
        };
        Relationships: [];
      };
      editorial_conversations: {
        Row: {
          context: Json;
          created_at: string;
          created_by: string | null;
          id: string;
          status: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          context?: Json;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Update: {
          context?: Json;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      editorial_generation_runs: {
        Row: {
          attempts: Json;
          completed_at: string | null;
          conversation_id: string;
          created_at: string;
          created_by: string | null;
          error_summary: string | null;
          id: string;
          idempotency_key: string;
          key_slot: string | null;
          model: string | null;
          prompt_version: string;
          request: Json;
          research_key_slot: string | null;
          research_model: string | null;
          started_at: string | null;
          status: string;
          user_message_id: string | null;
        };
        Insert: {
          attempts?: Json;
          completed_at?: string | null;
          conversation_id: string;
          created_at?: string;
          created_by?: string | null;
          error_summary?: string | null;
          id?: string;
          idempotency_key: string;
          key_slot?: string | null;
          model?: string | null;
          prompt_version?: string;
          request?: Json;
          research_key_slot?: string | null;
          research_model?: string | null;
          started_at?: string | null;
          status?: string;
          user_message_id?: string | null;
        };
        Update: {
          attempts?: Json;
          completed_at?: string | null;
          conversation_id?: string;
          created_at?: string;
          created_by?: string | null;
          error_summary?: string | null;
          id?: string;
          idempotency_key?: string;
          key_slot?: string | null;
          model?: string | null;
          prompt_version?: string;
          request?: Json;
          research_key_slot?: string | null;
          research_model?: string | null;
          started_at?: string | null;
          status?: string;
          user_message_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "editorial_generation_runs_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "editorial_conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "editorial_generation_runs_user_message_id_fkey";
            columns: ["user_message_id"];
            isOneToOne: false;
            referencedRelation: "editorial_messages";
            referencedColumns: ["id"];
          },
        ];
      };
      editorial_media: {
        Row: {
          alt_text: string;
          attribution: string;
          bucket: string;
          byte_size: number;
          created_at: string;
          created_by: string | null;
          id: string;
          license: string | null;
          mime_type: string;
          object_path: string;
          provider: string;
          public_url: string;
          source_url: string | null;
        };
        Insert: {
          alt_text?: string;
          attribution: string;
          bucket?: string;
          byte_size: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          license?: string | null;
          mime_type: string;
          object_path: string;
          provider: string;
          public_url: string;
          source_url?: string | null;
        };
        Update: {
          alt_text?: string;
          attribution?: string;
          bucket?: string;
          byte_size?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          license?: string | null;
          mime_type?: string;
          object_path?: string;
          provider?: string;
          public_url?: string;
          source_url?: string | null;
        };
        Relationships: [];
      };
      editorial_members: {
        Row: {
          created_at: string;
          created_by: string | null;
          display_name: string | null;
          is_active: boolean;
          role: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          display_name?: string | null;
          is_active?: boolean;
          role: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          display_name?: string | null;
          is_active?: boolean;
          role?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      editorial_messages: {
        Row: {
          actor_user_id: string | null;
          content: string;
          conversation_id: string;
          created_at: string;
          id: string;
          metadata: Json;
          role: string;
          status: string;
        };
        Insert: {
          actor_user_id?: string | null;
          content: string;
          conversation_id: string;
          created_at?: string;
          id?: string;
          metadata?: Json;
          role: string;
          status?: string;
        };
        Update: {
          actor_user_id?: string | null;
          content?: string;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          metadata?: Json;
          role?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "editorial_messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "editorial_conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      editorial_sources: {
        Row: {
          accessed_at: string;
          author: string | null;
          canonical_url: string | null;
          conversation_id: string | null;
          excerpt: string | null;
          generation_run_id: string | null;
          id: string;
          metadata: Json;
          published_at: string | null;
          publisher: string | null;
          source_type: string;
          title: string | null;
          url: string;
        };
        Insert: {
          accessed_at?: string;
          author?: string | null;
          canonical_url?: string | null;
          conversation_id?: string | null;
          excerpt?: string | null;
          generation_run_id?: string | null;
          id?: string;
          metadata?: Json;
          published_at?: string | null;
          publisher?: string | null;
          source_type?: string;
          title?: string | null;
          url: string;
        };
        Update: {
          accessed_at?: string;
          author?: string | null;
          canonical_url?: string | null;
          conversation_id?: string | null;
          excerpt?: string | null;
          generation_run_id?: string | null;
          id?: string;
          metadata?: Json;
          published_at?: string | null;
          publisher?: string | null;
          source_type?: string;
          title?: string | null;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "editorial_sources_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "editorial_conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "editorial_sources_generation_run_id_fkey";
            columns: ["generation_run_id"];
            isOneToOne: false;
            referencedRelation: "editorial_generation_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      migration_shadow_outputs: {
        Row: {
          created_at: string;
          id: string;
          output_type: string;
          payload: Json;
          pipeline_item_id: string | null;
          run_id: string;
          source_key: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          output_type: string;
          payload: Json;
          pipeline_item_id?: string | null;
          run_id: string;
          source_key: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          output_type?: string;
          payload?: Json;
          pipeline_item_id?: string | null;
          run_id?: string;
          source_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "migration_shadow_outputs_pipeline_item_id_fkey";
            columns: ["pipeline_item_id"];
            isOneToOne: false;
            referencedRelation: "pipeline_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "migration_shadow_outputs_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "pipeline_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      newsletter_subscribers: {
        Row: {
          email: string;
          email_normalized: string;
          frequency: string;
          id: string;
          status: string;
          subscribed_at: string;
          unsubscribed_at: string | null;
          unsubscribe_token: string;
          updated_at: string;
        };
        Insert: {
          email: string;
          email_normalized: string;
          frequency?: string;
          id?: string;
          status?: string;
          subscribed_at?: string;
          unsubscribed_at?: string | null;
          unsubscribe_token?: string;
          updated_at?: string;
        };
        Update: {
          email?: string;
          email_normalized?: string;
          frequency?: string;
          id?: string;
          status?: string;
          subscribed_at?: string;
          unsubscribed_at?: string | null;
          unsubscribe_token?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      operation_locks: {
        Row: {
          expires_at: string;
          job_name: string;
          locked_at: string;
          locked_by: string;
        };
        Insert: {
          expires_at: string;
          job_name: string;
          locked_at?: string;
          locked_by: string;
        };
        Update: {
          expires_at?: string;
          job_name?: string;
          locked_at?: string;
          locked_by?: string;
        };
        Relationships: [];
      };
      pipeline_items: {
        Row: {
          created_at: string;
          id: string;
          item_type: string;
          last_error: string | null;
          output: Json | null;
          published_at: string | null;
          raw_payload: Json;
          run_id: string;
          source: string | null;
          source_key: string;
          state: string;
          title: string;
          updated_at: string;
          url: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          item_type: string;
          last_error?: string | null;
          output?: Json | null;
          published_at?: string | null;
          raw_payload?: Json;
          run_id: string;
          source?: string | null;
          source_key: string;
          state?: string;
          title: string;
          updated_at?: string;
          url: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          item_type?: string;
          last_error?: string | null;
          output?: Json | null;
          published_at?: string | null;
          raw_payload?: Json;
          run_id?: string;
          source?: string | null;
          source_key?: string;
          state?: string;
          title?: string;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pipeline_items_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "pipeline_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      pipeline_jobs: {
        Row: {
          attempts: number;
          available_at: string;
          claimed_at: string | null;
          claimed_by: string | null;
          completed_at: string | null;
          created_at: string;
          heartbeat_at: string | null;
          id: string;
          idempotency_key: string;
          job_type: string;
          last_error: string | null;
          max_attempts: number;
          payload: Json;
          priority: number;
          result: Json | null;
          run_id: string;
          state: string;
          updated_at: string;
        };
        Insert: {
          attempts?: number;
          available_at?: string;
          claimed_at?: string | null;
          claimed_by?: string | null;
          completed_at?: string | null;
          created_at?: string;
          heartbeat_at?: string | null;
          id?: string;
          idempotency_key: string;
          job_type: string;
          last_error?: string | null;
          max_attempts?: number;
          payload?: Json;
          priority?: number;
          result?: Json | null;
          run_id: string;
          state?: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          available_at?: string;
          claimed_at?: string | null;
          claimed_by?: string | null;
          completed_at?: string | null;
          created_at?: string;
          heartbeat_at?: string | null;
          id?: string;
          idempotency_key?: string;
          job_type?: string;
          last_error?: string | null;
          max_attempts?: number;
          payload?: Json;
          priority?: number;
          result?: Json | null;
          run_id?: string;
          state?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pipeline_jobs_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "pipeline_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      pipeline_runs: {
        Row: {
          completed_at: string | null;
          created_at: string;
          errors: Json;
          id: string;
          idempotency_key: string;
          metrics: Json;
          mode: string;
          pipeline: string;
          started_at: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          errors?: Json;
          id?: string;
          idempotency_key: string;
          metrics?: Json;
          mode?: string;
          pipeline: string;
          started_at?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          errors?: Json;
          id?: string;
          idempotency_key?: string;
          metrics?: Json;
          mode?: string;
          pipeline?: string;
          started_at?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      public_api_rate_limits: {
        Row: {
          key_hash: string;
          request_count: number;
          updated_at: string;
          window_start: string;
        };
        Insert: {
          key_hash: string;
          request_count?: number;
          updated_at?: string;
          window_start: string;
        };
        Update: {
          key_hash?: string;
          request_count?: number;
          updated_at?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      report_runs: {
        Row: {
          error: string | null;
          finished_at: string | null;
          id: string;
          items_sent: number;
          started_at: string;
          status: string;
        };
        Insert: {
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          items_sent?: number;
          started_at?: string;
          status?: string;
        };
        Update: {
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          items_sent?: number;
          started_at?: string;
          status?: string;
        };
        Relationships: [];
      };
      sent_items: {
        Row: {
          category: string | null;
          content_hash: string;
          id: string;
          image_url: string | null;
          sent_at: string;
          signal_level: string;
          signal_reason: string | null;
          signal_score: number;
          source: string;
          summary: string | null;
          title: string;
          url: string;
        };
        Insert: {
          category?: string | null;
          content_hash: string;
          id?: string;
          image_url?: string | null;
          sent_at?: string;
          signal_level?: string;
          signal_reason?: string | null;
          signal_score?: number;
          source: string;
          summary?: string | null;
          title: string;
          url: string;
        };
        Update: {
          category?: string | null;
          content_hash?: string;
          id?: string;
          image_url?: string | null;
          sent_at?: string;
          signal_level?: string;
          signal_reason?: string | null;
          signal_score?: number;
          source?: string;
          summary?: string | null;
          title?: string;
          url?: string;
        };
        Relationships: [];
      };
      tech_news_items: {
        Row: {
          ai_model: string | null;
          article_body: string | null;
          article_summary: string | null;
          article_title: string | null;
          article_word_count: number | null;
          category: string | null;
          content_hash: string;
          created_at: string;
          enriched_at: string | null;
          enrichment_error: string | null;
          found_at: string;
          id: string;
          image_attribution: string | null;
          image_generated_at: string | null;
          image_keywords: string | null;
          image_provider: string | null;
          image_url: string | null;
          last_attempt_at: string | null;
          last_failure_reason: string | null;
          next_retry_at: string | null;
          retry_count: number;
          seo_description: string | null;
          seo_title: string | null;
          signal_level: string;
          signal_reason: string | null;
          signal_score: number;
          slug: string | null;
          source: string;
          source_author: string | null;
          source_canonical_url: string | null;
          source_published_at: string | null;
          source_sent_item_id: string | null;
          source_word_count: number | null;
          summary: string | null;
          title: string;
          updated_at: string;
          url: string;
        };
        Insert: {
          ai_model?: string | null;
          article_body?: string | null;
          article_summary?: string | null;
          article_title?: string | null;
          article_word_count?: number | null;
          category?: string | null;
          content_hash: string;
          created_at?: string;
          enriched_at?: string | null;
          enrichment_error?: string | null;
          found_at?: string;
          id?: string;
          image_attribution?: string | null;
          image_generated_at?: string | null;
          image_keywords?: string | null;
          image_provider?: string | null;
          image_url?: string | null;
          last_attempt_at?: string | null;
          last_failure_reason?: string | null;
          next_retry_at?: string | null;
          retry_count?: number;
          seo_description?: string | null;
          seo_title?: string | null;
          signal_level?: string;
          signal_reason?: string | null;
          signal_score?: number;
          slug?: string | null;
          source: string;
          source_author?: string | null;
          source_canonical_url?: string | null;
          source_published_at?: string | null;
          source_sent_item_id?: string | null;
          source_word_count?: number | null;
          summary?: string | null;
          title: string;
          updated_at?: string;
          url: string;
        };
        Update: {
          ai_model?: string | null;
          article_body?: string | null;
          article_summary?: string | null;
          article_title?: string | null;
          article_word_count?: number | null;
          category?: string | null;
          content_hash?: string;
          created_at?: string;
          enriched_at?: string | null;
          enrichment_error?: string | null;
          found_at?: string;
          id?: string;
          image_attribution?: string | null;
          image_generated_at?: string | null;
          image_keywords?: string | null;
          image_provider?: string | null;
          image_url?: string | null;
          last_attempt_at?: string | null;
          last_failure_reason?: string | null;
          next_retry_at?: string | null;
          retry_count?: number;
          seo_description?: string | null;
          seo_title?: string | null;
          signal_level?: string;
          signal_reason?: string | null;
          signal_score?: number;
          slug?: string | null;
          source?: string;
          source_author?: string | null;
          source_canonical_url?: string | null;
          source_published_at?: string | null;
          source_sent_item_id?: string | null;
          source_word_count?: number | null;
          summary?: string | null;
          title?: string;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tech_news_items_source_sent_item_id_fkey";
            columns: ["source_sent_item_id"];
            isOneToOne: false;
            referencedRelation: "sent_items";
            referencedColumns: ["id"];
          },
        ];
      };
      topic_news_items: {
        Row: {
          ai_model: string | null;
          article_body: string | null;
          article_summary: string | null;
          article_title: string | null;
          article_word_count: number | null;
          category: string | null;
          content_hash: string;
          country: string | null;
          created_at: string;
          enriched_at: string | null;
          enrichment_error: string | null;
          found_at: string;
          id: string;
          image_attribution: string | null;
          image_generated_at: string | null;
          image_keywords: string | null;
          image_provider: string | null;
          image_url: string | null;
          language: string;
          last_attempt_at: string | null;
          last_failure_reason: string | null;
          next_retry_at: string | null;
          provider: string;
          published_at: string | null;
          query: string;
          raw_metadata: Json;
          retry_count: number;
          seo_description: string | null;
          seo_title: string | null;
          signal_level: string;
          signal_reason: string | null;
          signal_score: number;
          slug: string | null;
          source: string;
          source_author: string | null;
          source_canonical_url: string | null;
          source_word_count: number | null;
          summary: string | null;
          title: string;
          topic: string;
          updated_at: string;
          url: string;
        };
        Insert: {
          ai_model?: string | null;
          article_body?: string | null;
          article_summary?: string | null;
          article_title?: string | null;
          article_word_count?: number | null;
          category?: string | null;
          content_hash: string;
          country?: string | null;
          created_at?: string;
          enriched_at?: string | null;
          enrichment_error?: string | null;
          found_at?: string;
          id?: string;
          image_attribution?: string | null;
          image_generated_at?: string | null;
          image_keywords?: string | null;
          image_provider?: string | null;
          image_url?: string | null;
          language?: string;
          last_attempt_at?: string | null;
          last_failure_reason?: string | null;
          next_retry_at?: string | null;
          provider: string;
          published_at?: string | null;
          query: string;
          raw_metadata?: Json;
          retry_count?: number;
          seo_description?: string | null;
          seo_title?: string | null;
          signal_level?: string;
          signal_reason?: string | null;
          signal_score?: number;
          slug?: string | null;
          source: string;
          source_author?: string | null;
          source_canonical_url?: string | null;
          source_word_count?: number | null;
          summary?: string | null;
          title: string;
          topic: string;
          updated_at?: string;
          url: string;
        };
        Update: {
          ai_model?: string | null;
          article_body?: string | null;
          article_summary?: string | null;
          article_title?: string | null;
          article_word_count?: number | null;
          category?: string | null;
          content_hash?: string;
          country?: string | null;
          created_at?: string;
          enriched_at?: string | null;
          enrichment_error?: string | null;
          found_at?: string;
          id?: string;
          image_attribution?: string | null;
          image_generated_at?: string | null;
          image_keywords?: string | null;
          image_provider?: string | null;
          image_url?: string | null;
          language?: string;
          last_attempt_at?: string | null;
          last_failure_reason?: string | null;
          next_retry_at?: string | null;
          provider?: string;
          published_at?: string | null;
          query?: string;
          raw_metadata?: Json;
          retry_count?: number;
          seo_description?: string | null;
          seo_title?: string | null;
          signal_level?: string;
          signal_reason?: string | null;
          signal_score?: number;
          slug?: string | null;
          source?: string;
          source_author?: string | null;
          source_canonical_url?: string | null;
          source_word_count?: number | null;
          summary?: string | null;
          title?: string;
          topic?: string;
          updated_at?: string;
          url?: string;
        };
        Relationships: [];
      };
      user_alert_keywords: {
        Row: {
          channels: string[];
          created_at: string;
          id: string;
          is_active: boolean;
          keyword: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          channels?: string[];
          created_at?: string;
          id?: string;
          is_active?: boolean;
          keyword: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          channels?: string[];
          created_at?: string;
          id?: string;
          is_active?: boolean;
          keyword?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_bots: {
        Row: {
          chat_id: string;
          created_at: string;
          encrypted_bot_token: string;
          is_active: boolean;
          last_validated_at: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          chat_id: string;
          created_at?: string;
          encrypted_bot_token: string;
          is_active?: boolean;
          last_validated_at?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          chat_id?: string;
          created_at?: string;
          encrypted_bot_token?: string;
          is_active?: boolean;
          last_validated_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_newsletter_preferences: {
        Row: {
          categories: string[];
          created_at: string;
          email: string;
          email_enabled: boolean;
          frequency: string;
          min_signal_level: string;
          telegram_enabled: boolean;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          categories?: string[];
          created_at?: string;
          email: string;
          email_enabled?: boolean;
          frequency?: string;
          min_signal_level?: string;
          telegram_enabled?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          categories?: string[];
          created_at?: string;
          email?: string;
          email_enabled?: boolean;
          frequency?: string;
          min_signal_level?: string;
          telegram_enabled?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      claim_delivery_outbox: {
        Args: { p_channels: string[]; p_limit?: number; p_worker: string };
        Returns: {
          attempts: number;
          available_at: string;
          channel: string;
          claimed_at: string | null;
          claimed_by: string | null;
          completed_at: string | null;
          created_at: string;
          id: string;
          idempotency_key: string;
          last_error: string | null;
          max_attempts: number;
          payload: Json;
          result: Json | null;
          run_id: string | null;
          sent_at: string | null;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "delivery_outbox";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_pipeline_jobs: {
        Args: { p_job_types: string[]; p_limit?: number; p_worker: string };
        Returns: {
          attempts: number;
          available_at: string;
          claimed_at: string | null;
          claimed_by: string | null;
          completed_at: string | null;
          created_at: string;
          heartbeat_at: string | null;
          id: string;
          idempotency_key: string;
          job_type: string;
          last_error: string | null;
          max_attempts: number;
          payload: Json;
          priority: number;
          result: Json | null;
          run_id: string;
          state: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "pipeline_jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      complete_delivery_outbox: {
        Args: {
          p_id: string;
          p_result?: Json;
          p_status: string;
          p_worker: string;
        };
        Returns: boolean;
      };
      complete_pipeline_job: {
        Args: { p_job_id: string; p_result?: Json; p_worker: string };
        Returns: boolean;
      };
      consume_public_api_rate_limit: {
        Args: {
          p_key_hash: string;
          p_max_requests?: number;
          p_window_seconds?: number;
        };
        Returns: {
          allowed: boolean;
          remaining: number;
          reset_at: string;
        }[];
      };
      sent_item_daily_counts: {
        Args: { p_days?: number };
        Returns: {
          date_key: string;
          item_count: number;
        }[];
      };
      editorial_assert_role: {
        Args: { p_actor_id: string; p_minimum_rank: number };
        Returns: string;
      };
      editorial_create_article: {
        Args: {
          p_actor_id: string;
          p_conversation_id: string;
          p_generation_run_id: string;
          p_key_slot: string;
          p_model: string;
          p_payload: Json;
          p_request_id?: string;
          p_source_ids: string[];
        };
        Returns: Json;
      };
      editorial_publish_article: {
        Args: {
          p_actor_id: string;
          p_article_id: string;
          p_expected_revision: number;
          p_idempotency_key: string;
          p_request_id?: string;
        };
        Returns: Json;
      };
      editorial_role_rank: { Args: { p_role: string }; Returns: number };
      editorial_set_article_media: {
        Args: {
          p_actor_id: string;
          p_article_id: string;
          p_expected_revision: number;
          p_media_id: string;
          p_request_id?: string;
        };
        Returns: Json;
      };
      editorial_transition_article: {
        Args: {
          p_action: string;
          p_actor_id: string;
          p_article_id: string;
          p_expected_revision: number;
          p_reason?: string;
          p_request_id?: string;
        };
        Returns: Json;
      };
      editorial_update_article: {
        Args: {
          p_actor_id: string;
          p_article_id: string;
          p_change_summary?: string;
          p_expected_revision: number;
          p_patch: Json;
          p_request_id?: string;
        };
        Returns: Json;
      };
      invoke_internal_edge: {
        Args: { p_body?: Json; p_function: string };
        Returns: number;
      };
      is_editorial_member: { Args: { p_user_id: string }; Returns: boolean };
      notiwilson_runtime_health: { Args: never; Returns: Json };
      recover_stale_delivery_outbox: {
        Args: { p_stale_after_seconds?: number };
        Returns: number;
      };
      recover_stale_pipeline_jobs: {
        Args: { p_stale_after_seconds?: number };
        Returns: number;
      };
      retry_delivery_outbox: {
        Args: {
          p_error: string;
          p_id: string;
          p_retryable?: boolean;
          p_worker: string;
        };
        Returns: string;
      };
      retry_pipeline_job: {
        Args: {
          p_error: string;
          p_job_id: string;
          p_retryable?: boolean;
          p_worker: string;
        };
        Returns: string;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
