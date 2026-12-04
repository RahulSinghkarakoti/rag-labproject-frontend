export type RunStep = {
  id: string;
  run_id: string;
  parent_step_id?: string | null;
  step_type: string;
  sequence: number;
  status: string;
  input?: any;
  output?: any;
  config?: any;
  error?: any;
  started_at?: string | null;
  completed_at?: string | null;
  metadata?: any;
};

export type ModelCall = {
  id: string;
  run_id: string;
  provider: string;
  model: string;
  request?: Record<string, any> | null;
  response?: Record<string, any> | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  total_tokens?: number | null;
  latency_ms?: number | null;
  status: string;
  error?: Record<string, any> | null;
};

export type RunDetails = {
  id: string;
  thread_id: string;
  input_message_id?: string | null;
  output_message_id?: string | null;
  run_type: string;
  status: string;
  started_at?: string | null;
  completed_at?: string | null;
  error?: Record<string, any> | null;
  steps: RunStep[];
  model_calls?: ModelCall[];
};
