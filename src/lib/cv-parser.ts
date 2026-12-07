import { callChatJson } from "@/server/llm-client";
import { extractText } from "unpdf";
import { z } from "zod";
import {
  STARTUP_STAGES,
  type StartupStage,
  type UserProfile,
  UserProfileSchema,
} from "./types";
import { uniqueStrings } from "./utils";

// ---------------------------------------------------------------------------
// Optional Local Ollama / BYOK LLM Config (Zero Paid Keys Required)
// ---------------------------------------------------------------------------

export const LlmConfigSchema = z.object({
  provider: z.enum(["none", "ollama", "byok"]).default("none"),
  baseUrl: z.string().trim().url().optional(),
  apiKey: z.string().trim().optional(),
  model: z.string().trim().optional(),
  timeoutMs: z.number().int().min(1000).max(30000).optional(),
});

export type LlmConfig = z.infer<typeof LlmConfigSchema>;

// ---------------------------------------------------------------------------
// 1. Local PDF Text Extraction (unpdf — Node & Vercel compatible)
// ---------------------------------------------------------------------------

const PDF_MAGIC_HEADER = "%PDF-";

/**
 * Extract clean text from a PDF buffer using `unpdf` with zero native canvas dependencies.
 */
export async function extractTextFromPdfBuffer(
  buffer: Uint8Array
): Promise<string> {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error("PDF buffer is empty.");
  }

  // Copy into a clean Uint8Array so Node Buffer views or transferable buffers never cause pdfjs issues.
  const copy = new Uint8Array(buffer.byteLength);
  copy.set(buffer);

  const headerProbe = new TextDecoder("latin1").decode(copy.subarray(0, 1024));
  if (!headerProbe.includes(PDF_MAGIC_HEADER)) {
    throw new Error("Invalid PDF file: missing %PDF- header.");
  }

  const result = await extractText(copy, { mergePages: true });
  const raw = Array.isArray(result.text)
    ? result.text.join("\n")
    : String(result.text ?? "");

  return normalizeExtractedText(raw);
}

/**
 * Clean control characters, ligatures, and whitespace while keeping line structure intact.
 */
export function normalizeExtractedText(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/[\u200b-\u200d\ufeff\u00ad]/g, "")
    .replace(/\ufb01/g, "fi")
    .replace(/\ufb02/g, "fl")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// 2. Curated Taxonomies (Skills, Colleges, Companies, Locations, Roles, Interests)
// ---------------------------------------------------------------------------

interface PatternEntry {
  canonical: string;
  patterns: RegExp[];
}

function kw(word: string): RegExp {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Use non-alphanumeric boundaries so C++, Next.js, Node.js, .NET match cleanly
  return new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, "i");
}

function kwCaseSensitive(word: string): RegExp {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`);
}

const SKILL_TAXONOMY: PatternEntry[] = [
  // Languages
  { canonical: "TypeScript", patterns: [kw("TypeScript"), kw("TSX")] },
  { canonical: "JavaScript", patterns: [kw("JavaScript"), kw("ES6"), kw("ECMAScript")] },
  { canonical: "Python", patterns: [kw("Python"), kw("Python3")] },
  {
    canonical: "Go",
    patterns: [
      kw("Golang"),
      kw("Go lang"),
      /(?<![A-Za-z0-9-])Go(?!-to\b)(?=\s*[,/|)\n•]|(?:\s+[—–-]\s)|(?:\s+(?:services|backend|microservices|runtime|concurrency|developer|engineer)))/,
    ],
  },
  { canonical: "Rust", patterns: [kw("Rust"), kw("Rustlang")] },
  { canonical: "Java", patterns: [/(?<![A-Za-z0-9])Java(?!Script)(?![A-Za-z0-9])/i] },
  { canonical: "C++", patterns: [kw("C++"), kw("CPP")] },
  { canonical: "C#", patterns: [kw("C#"), kw("CSharp")] },
  { canonical: "Kotlin", patterns: [kw("Kotlin")] },
  { canonical: "Swift", patterns: [kw("Swift"), kw("SwiftUI")] },
  { canonical: "Ruby", patterns: [kw("Ruby"), kw("Ruby on Rails")] },
  { canonical: "Scala", patterns: [kw("Scala")] },
  { canonical: "PHP", patterns: [kw("PHP"), kw("Laravel")] },
  { canonical: "Elixir", patterns: [kw("Elixir"), kw("Phoenix")] },
  { canonical: "SQL", patterns: [kw("SQL"), kw("PL/SQL")] },
  { canonical: "Bash", patterns: [kw("Bash"), kw("Shell Scripting")] },
  { canonical: "Solidity", patterns: [kw("Solidity")] },

  // Frontend & Mobile
  { canonical: "React", patterns: [kw("React"), kw("React.js"), kw("ReactJS")] },
  { canonical: "Next.js", patterns: [kw("Next.js"), kw("NextJS"), kw("Next js")] },
  { canonical: "Vue.js", patterns: [kw("Vue.js"), kw("VueJS"), kw("Nuxt")] },
  { canonical: "Svelte", patterns: [kw("Svelte"), kw("SvelteKit")] },
  { canonical: "Angular", patterns: [kw("Angular"), kw("AngularJS")] },
  { canonical: "Tailwind CSS", patterns: [kw("Tailwind"), kw("Tailwind CSS"), kw("TailwindCSS")] },
  { canonical: "HTML/CSS", patterns: [kw("HTML5"), kw("CSS3"), kw("HTML/CSS")] },
  { canonical: "Redux", patterns: [kw("Redux"), kw("Redux Toolkit")] },
  { canonical: "Zustand", patterns: [kw("Zustand")] },
  { canonical: "TanStack Query", patterns: [kw("TanStack Query"), kw("React Query")] },
  { canonical: "Framer Motion", patterns: [kw("Framer Motion")] },
  { canonical: "Design Systems", patterns: [kw("Design Systems"), kw("Storybook"), kw("Radix UI"), kw("shadcn")] },
  { canonical: "Vite", patterns: [kw("Vite")] },
  { canonical: "Webpack", patterns: [kw("Webpack")] },
  { canonical: "WebSockets", patterns: [kw("WebSocket"), kw("WebSockets"), kw("Socket.io")] },
  { canonical: "WebRTC", patterns: [kw("WebRTC"), kw("LiveKit")] },
  { canonical: "PWA", patterns: [kw("PWA"), kw("Progressive Web App")] },
  { canonical: "React Native", patterns: [kw("React Native")] },
  { canonical: "Expo", patterns: [kw("Expo")] },
  { canonical: "Flutter", patterns: [kw("Flutter"), kw("Dart")] },
  { canonical: "Android", patterns: [kw("Android"), kw("Jetpack Compose")] },
  { canonical: "iOS", patterns: [kwCaseSensitive("iOS"), kw("UIKit")] },
  { canonical: "Electron", patterns: [kw("Electron")] },

  // Backend & APIs
  { canonical: "Node.js", patterns: [kw("Node.js"), kw("NodeJS"), kw("Node js")] },
  { canonical: "Express", patterns: [kw("Express.js"), kw("ExpressJS"), kwCaseSensitive("Express")] },
  { canonical: "NestJS", patterns: [kw("NestJS"), kw("Nest.js")] },
  { canonical: "FastAPI", patterns: [kw("FastAPI")] },
  { canonical: "Django", patterns: [kw("Django"), kw("DRF")] },
  { canonical: "Flask", patterns: [kw("Flask")] },
  { canonical: "Spring Boot", patterns: [kw("Spring Boot"), kw("Spring Framework")] },
  { canonical: "GraphQL", patterns: [kw("GraphQL"), kw("Apollo GraphQL"), kw("Hasura")] },
  { canonical: "REST APIs", patterns: [kw("REST API"), kw("REST APIs"), kw("RESTful")] },
  { canonical: "gRPC", patterns: [kw("gRPC"), kw("Protobuf"), kw("Protocol Buffers")] },
  { canonical: "tRPC", patterns: [kw("tRPC")] },
  { canonical: "Microservices", patterns: [kw("Microservices"), kw("Microservice")] },
  { canonical: "Distributed Systems", patterns: [kw("Distributed Systems"), kw("Consensus"), kw("Raft")] },
  { canonical: "System Design", patterns: [kw("System Design"), kw("High Availability")] },
  { canonical: "Event-Driven Architecture", patterns: [kw("Event-Driven"), kw("Event Driven"), kw("Pub/Sub")] },
  { canonical: "Webhooks", patterns: [kw("Webhooks"), kw("Webhook")] },

  // Databases, Storage & Messaging
  { canonical: "PostgreSQL", patterns: [kw("PostgreSQL"), kw("Postgres"), kw("PSQL")] },
  { canonical: "MySQL", patterns: [kw("MySQL"), kw("MariaDB")] },
  { canonical: "MongoDB", patterns: [kw("MongoDB"), kw("Mongoose")] },
  { canonical: "Redis", patterns: [kw("Redis"), kw("Upstash")] },
  { canonical: "SQLite", patterns: [kw("SQLite"), kw("LibSQL"), kw("Turso")] },
  { canonical: "Elasticsearch", patterns: [kw("Elasticsearch"), kw("OpenSearch")] },
  { canonical: "ClickHouse", patterns: [kw("ClickHouse")] },
  { canonical: "DynamoDB", patterns: [kw("DynamoDB")] },
  { canonical: "Cassandra", patterns: [kw("Cassandra"), kw("ScyllaDB")] },
  { canonical: "Supabase", patterns: [kw("Supabase")] },
  { canonical: "Firebase", patterns: [kw("Firebase"), kw("Firestore")] },
  { canonical: "Prisma", patterns: [kw("Prisma")] },
  { canonical: "Drizzle ORM", patterns: [kw("Drizzle"), kw("Drizzle ORM")] },
  { canonical: "Kafka", patterns: [kw("Kafka"), kw("Apache Kafka"), kw("Redpanda")] },
  { canonical: "RabbitMQ", patterns: [kw("RabbitMQ")] },
  { canonical: "BullMQ", patterns: [kw("BullMQ"), kw("Celery"), kw("Temporal")] },
  { canonical: "Vector Databases", patterns: [kw("pgvector"), kw("Pinecone"), kw("Qdrant"), kw("Weaviate"), kw("Milvus"), kw("ChromaDB"), kw("Vector DB")] },

  // AI / ML / LLMs
  { canonical: "PyTorch", patterns: [kw("PyTorch")] },
  { canonical: "TensorFlow", patterns: [kw("TensorFlow"), kw("Keras")] },
  { canonical: "LLMs", patterns: [kw("LLM"), kw("LLMs"), kw("Large Language Models"), kw("GenAI"), kw("Generative AI")] },
  { canonical: "RAG", patterns: [kwCaseSensitive("RAG"), kw("Retrieval-Augmented"), kw("Retrieval Augmented")] },
  { canonical: "AI Agents", patterns: [kw("AI Agents"), kw("Agentic"), kw("Tool Calling"), kw("LangGraph"), kw("CrewAI")] },
  { canonical: "LangChain", patterns: [kw("LangChain")] },
  { canonical: "LlamaIndex", patterns: [kw("LlamaIndex")] },
  { canonical: "Voice AI", patterns: [kw("Voice AI"), kw("TTS"), kw("STT"), kw("ASR"), kw("Speech-to-Text"), kw("Whisper"), kw("Deepgram"), kw("ElevenLabs")] },
  { canonical: "NLP", patterns: [kwCaseSensitive("NLP"), kw("Natural Language Processing")] },
  { canonical: "Computer Vision", patterns: [kw("Computer Vision"), kw("OpenCV"), kw("YOLO")] },
  { canonical: "Hugging Face", patterns: [kw("Hugging Face"), kw("HuggingFace"), kw("Transformers")] },
  { canonical: "Fine-Tuning", patterns: [kw("Fine-Tuning"), kw("Fine Tuning"), kw("LoRA"), kw("QLoRA"), kw("RLHF"), kw("DPO")] },
  { canonical: "Prompt Engineering", patterns: [kw("Prompt Engineering"), kw("Evals"), kw("LLM Evaluation")] },
  { canonical: "Embeddings", patterns: [kw("Embeddings"), kw("Semantic Search")] },
  { canonical: "vLLM", patterns: [kw("vLLM"), kw("TensorRT"), kw("ONNX"), kw("Triton")] },
  { canonical: "Ollama", patterns: [kw("Ollama"), kw("llama.cpp")] },
  { canonical: "CUDA", patterns: [kw("CUDA"), kw("GPU Kernels")] },
  { canonical: "Scikit-learn", patterns: [kw("Scikit-learn"), kw("sklearn")] },
  { canonical: "Pandas", patterns: [kw("Pandas"), kw("Polars")] },
  { canonical: "NumPy", patterns: [kw("NumPy")] },
  { canonical: "Machine Learning", patterns: [kw("Machine Learning"), kw("Deep Learning")] },

  // Infra, DevOps, Cloud & Observability
  { canonical: "Docker", patterns: [kw("Docker"), kw("Containers")] },
  { canonical: "Kubernetes", patterns: [kw("Kubernetes"), kw("K8s"), kw("Helm")] },
  { canonical: "AWS", patterns: [kwCaseSensitive("AWS"), kw("Amazon Web Services"), kw("EC2"), kw("S3"), kw("AWS Lambda")] },
  { canonical: "GCP", patterns: [kwCaseSensitive("GCP"), kw("Google Cloud")] },
  { canonical: "Azure", patterns: [kw("Azure")] },
  { canonical: "Terraform", patterns: [kw("Terraform"), kw("Infrastructure as Code"), kw("Pulumi")] },
  { canonical: "CI/CD", patterns: [kw("CI/CD"), kw("GitHub Actions"), kw("Jenkins"), kw("ArgoCD")] },
  { canonical: "Linux", patterns: [kw("Linux"), kw("Ubuntu")] },
  { canonical: "Nginx", patterns: [kw("Nginx"), kw("Envoy")] },
  { canonical: "Cloudflare Workers", patterns: [kw("Cloudflare Workers"), kw("Cloudflare")] },
  { canonical: "Vercel", patterns: [kw("Vercel")] },
  { canonical: "Serverless", patterns: [kw("Serverless")] },
  { canonical: "Observability", patterns: [kw("Observability"), kw("OpenTelemetry"), kw("Datadog"), kw("Sentry")] },
  { canonical: "Prometheus", patterns: [kw("Prometheus"), kw("Grafana")] },

  // Testing, Quality & Security
  { canonical: "Testing", patterns: [kw("Vitest"), kw("Jest"), kw("Playwright"), kw("Cypress"), kw("Pytest")] },
  { canonical: "Auth & Security", patterns: [kw("OAuth"), kw("OAuth2"), kw("JWT"), kw("RBAC"), kw("SSO"), kw("SAML")] },
  { canonical: "Cryptography", patterns: [kw("Cryptography"), kw("Zero Knowledge"), kw("TLS")] },

  // Fintech, Data & Product
  { canonical: "Payments", patterns: [kw("Payments"), kw("Payment Gateway"), kw("Stripe"), kw("Razorpay API"), kw("Ledger")] },
  { canonical: "UPI", patterns: [kwCaseSensitive("UPI"), kw("NPCI"), kw("Account Aggregator")] },
  { canonical: "Data Engineering", patterns: [kw("Data Engineering"), kw("ETL"), kw("ELT"), kw("Data Pipelines")] },
  { canonical: "Apache Spark", patterns: [kw("Apache Spark"), kw("PySpark")] },
  { canonical: "Airflow", patterns: [kw("Airflow"), kw("Dagster"), kw("dbt")] },
  { canonical: "Snowflake", patterns: [kw("Snowflake"), kw("BigQuery"), kw("Redshift")] },
  { canonical: "Product Analytics", patterns: [kw("PostHog"), kw("Mixpanel"), kw("Amplitude"), kw("A/B Testing")] },
  { canonical: "UI/UX & Figma", patterns: [kw("Figma"), kw("UI/UX"), kw("Product Design")] },
  { canonical: "Growth Engineering", patterns: [kw("Growth Engineering"), kw("SEO"), kw("Conversion Optimization")] },
  { canonical: "Git", patterns: [kw("Git"), kw("GitHub")] },
];

const INSTITUTION_TAXONOMY: PatternEntry[] = [
  // IITs
  { canonical: "IIT Bombay", patterns: [kw("IIT Bombay"), kw("IIT-Bombay"), kw("IITB"), kw("Indian Institute of Technology Bombay"), kw("Indian Institute of Technology, Bombay")] },
  { canonical: "IIT Delhi", patterns: [kw("IIT Delhi"), kw("IIT-Delhi"), kw("IITD"), kw("Indian Institute of Technology Delhi"), kw("Indian Institute of Technology, Delhi")] },
  { canonical: "IIT Madras", patterns: [kw("IIT Madras"), kw("IIT-Madras"), kw("IITM"), kw("Indian Institute of Technology Madras"), kw("Indian Institute of Technology, Madras")] },
  { canonical: "IIT Kanpur", patterns: [kw("IIT Kanpur"), kw("IIT-Kanpur"), kw("IITK"), kw("Indian Institute of Technology Kanpur"), kw("Indian Institute of Technology, Kanpur")] },
  { canonical: "IIT Kharagpur", patterns: [kw("IIT Kharagpur"), kw("IIT-Kharagpur"), kw("IIT KGP"), kw("IITKGP"), kw("Indian Institute of Technology Kharagpur"), kw("Indian Institute of Technology, Kharagpur")] },
  { canonical: "IIT Roorkee", patterns: [kw("IIT Roorkee"), kw("IIT-Roorkee"), kw("IITR"), kw("Indian Institute of Technology Roorkee"), kw("Indian Institute of Technology, Roorkee")] },
  { canonical: "IIT Guwahati", patterns: [kw("IIT Guwahati"), kw("IIT-Guwahati"), kw("IITG"), kw("Indian Institute of Technology Guwahati")] },
  { canonical: "IIT Hyderabad", patterns: [kw("IIT Hyderabad"), kw("IIT-Hyderabad"), kw("IITH"), kw("Indian Institute of Technology Hyderabad")] },
  { canonical: "IIT BHU", patterns: [kw("IIT BHU"), kw("IIT-BHU"), kw("IIT Varanasi"), kw("IIT (BHU)")] },
  { canonical: "IIT Indore", patterns: [kw("IIT Indore"), kw("Indian Institute of Technology Indore")] },
  { canonical: "IIT Patna", patterns: [kw("IIT Patna"), kw("Indian Institute of Technology Patna")] },
  { canonical: "IIT Ropar", patterns: [kw("IIT Ropar"), kw("Indian Institute of Technology Ropar")] },
  { canonical: "IIT Gandhinagar", patterns: [kw("IIT Gandhinagar"), kw("IITGN")] },
  { canonical: "IIT Jodhpur", patterns: [kw("IIT Jodhpur")] },
  { canonical: "IIT Mandi", patterns: [kw("IIT Mandi")] },
  { canonical: "IIT Bhubaneswar", patterns: [kw("IIT Bhubaneswar")] },
  { canonical: "IIT Dhanbad", patterns: [kw("IIT Dhanbad"), kw("IIT ISM"), kw("ISM Dhanbad")] },

  // BITS, IIITs, IISc
  { canonical: "BITS Pilani", patterns: [kw("BITS Pilani"), kw("BITS-Pilani"), kw("Birla Institute of Technology and Science"), kw("BITS Goa"), kw("BITS Hyderabad")] },
  { canonical: "IIIT Hyderabad", patterns: [kw("IIIT Hyderabad"), kw("IIIT-Hyderabad"), kw("IIIT-H"), kw("IIITH")] },
  { canonical: "IIIT Bangalore", patterns: [kw("IIIT Bangalore"), kw("IIIT-Bangalore"), kw("IIIT-B"), kw("IIITB")] },
  { canonical: "IIIT Delhi", patterns: [kw("IIIT Delhi"), kw("IIIT-Delhi"), kw("IIIT-D"), kw("IIITD")] },
  { canonical: "IIIT Allahabad", patterns: [kw("IIIT Allahabad"), kw("IIIT-Allahabad"), kw("IIITA")] },
  { canonical: "IISc Bangalore", patterns: [kw("IISc Bangalore"), kw("IISc Bengaluru"), kw("IISc"), kw("Indian Institute of Science")] },

  // NITs
  { canonical: "NIT Trichy", patterns: [kw("NIT Trichy"), kw("NIT Tiruchirappalli"), kw("NITT")] },
  { canonical: "NIT Surathkal", patterns: [kw("NIT Surathkal"), kw("NITK"), kw("NIT Karnataka")] },
  { canonical: "NIT Warangal", patterns: [kw("NIT Warangal"), kw("NITW")] },
  { canonical: "NIT Calicut", patterns: [kw("NIT Calicut"), kw("NITC")] },
  { canonical: "NIT Rourkela", patterns: [kw("NIT Rourkela"), kw("NITRKL")] },
  { canonical: "NIT Allahabad", patterns: [kw("NIT Allahabad"), kw("MNNIT"), kw("MNNIT Allahabad")] },
  { canonical: "NIT Jaipur", patterns: [kw("NIT Jaipur"), kw("MNIT Jaipur"), kw("MNIT")] },
  { canonical: "NIT Nagpur", patterns: [kw("NIT Nagpur"), kw("VNIT")] },
  { canonical: "NIT Kurukshetra", patterns: [kw("NIT Kurukshetra")] },
  { canonical: "NIT Durgapur", patterns: [kw("NIT Durgapur")] },
  { canonical: "NIT Silchar", patterns: [kw("NIT Silchar")] },

  // Premier Indian Engineering & Private Universities
  { canonical: "DTU", patterns: [kw("DTU"), kw("Delhi Technological University"), kw("DCE")] },
  { canonical: "NSUT", patterns: [kw("NSUT"), kw("NSIT"), kw("Netaji Subhas University of Technology")] },
  { canonical: "VIT Vellore", patterns: [kw("VIT Vellore"), kw("Vellore Institute of Technology"), kwCaseSensitive("VIT")] },
  { canonical: "SRM University", patterns: [kw("SRM Institute"), kw("SRM University"), kw("SRMIST"), kwCaseSensitive("SRM")] },
  { canonical: "Manipal Institute of Technology", patterns: [kw("Manipal Institute of Technology"), kw("MIT Manipal"), kw("Manipal University")] },
  { canonical: "Jadavpur University", patterns: [kw("Jadavpur University")] },
  { canonical: "Anna University", patterns: [kw("Anna University"), kw("CEG Guindy")] },
  { canonical: "COEP", patterns: [kw("COEP"), kw("College of Engineering Pune")] },
  { canonical: "VJTI", patterns: [kw("VJTI"), kw("Veermata Jijabai Technological Institute")] },
  { canonical: "RVCE", patterns: [kw("RVCE"), kw("RV College of Engineering")] },
  { canonical: "PES University", patterns: [kw("PES University"), kw("PESIT")] },
  { canonical: "Thapar University", patterns: [kw("Thapar Institute"), kw("Thapar University"), kw("TIET")] },
  { canonical: "DAIICT", patterns: [kw("DAIICT"), kw("DA-IICT")] },
  { canonical: "LNMIIT", patterns: [kw("LNMIIT")] },
  { canonical: "Ashoka University", patterns: [kw("Ashoka University")] },
  { canonical: "Plaksha University", patterns: [kw("Plaksha University")] },
  { canonical: "Scaler School of Technology", patterns: [kw("Scaler School of Technology")] },

  // IIMs & Business Schools
  { canonical: "IIM Ahmedabad", patterns: [kw("IIM Ahmedabad"), kw("IIM-A"), kw("IIMA")] },
  { canonical: "IIM Bangalore", patterns: [kw("IIM Bangalore"), kw("IIM Bengaluru"), kw("IIM-B"), kw("IIMB")] },
  { canonical: "IIM Calcutta", patterns: [kw("IIM Calcutta"), kw("IIM-C"), kw("IIMC")] },
  { canonical: "IIM Lucknow", patterns: [kw("IIM Lucknow"), kw("IIM-L")] },
  { canonical: "IIM Kozhikode", patterns: [kw("IIM Kozhikode"), kw("IIM-K")] },
  { canonical: "IIM Indore", patterns: [kw("IIM Indore"), kw("IIM-I")] },
  { canonical: "ISB Hyderabad", patterns: [kw("ISB Hyderabad"), kw("Indian School of Business"), kwCaseSensitive("ISB")] },
  { canonical: "XLRI", patterns: [kw("XLRI")] },

  // Global Universities
  { canonical: "Stanford University", patterns: [kw("Stanford University"), kw("Stanford")] },
  {
    canonical: "MIT",
    patterns: [
      kw("Massachusetts Institute of Technology"),
      /(?<![A-Za-z0-9])MIT(?!\s+(?:Manipal|Licen[cs]e))(?![A-Za-z0-9])/,
    ],
  },
  { canonical: "Carnegie Mellon University", patterns: [kw("Carnegie Mellon"), kwCaseSensitive("CMU")] },
  { canonical: "UC Berkeley", patterns: [kw("UC Berkeley"), kw("University of California, Berkeley")] },
  { canonical: "Harvard University", patterns: [kw("Harvard University"), kw("Harvard")] },
  { canonical: "University of Oxford", patterns: [kw("University of Oxford"), kw("Oxford University")] },
  { canonical: "University of Cambridge", patterns: [kw("University of Cambridge"), kw("Cambridge University")] },
  { canonical: "Georgia Tech", patterns: [kw("Georgia Tech"), kw("Georgia Institute of Technology")] },
  { canonical: "UIUC", patterns: [kw("UIUC"), kw("University of Illinois Urbana-Champaign")] },
  { canonical: "Cornell University", patterns: [kw("Cornell University"), kw("Cornell Tech")] },
  { canonical: "ETH Zurich", patterns: [kw("ETH Zurich")] },
  { canonical: "NUS", patterns: [kw("National University of Singapore"), kwCaseSensitive("NUS")] },
  { canonical: "University of Waterloo", patterns: [kw("University of Waterloo")] },
  { canonical: "UT Austin", patterns: [kw("UT Austin"), kw("University of Texas at Austin")] },
  { canonical: "Columbia University", patterns: [kw("Columbia University")] },
  { canonical: "NYU", patterns: [kw("New York University"), kwCaseSensitive("NYU")] },
];

const KNOWN_COMPANIES: PatternEntry[] = [
  // Indian Startups & Unicorns
  { canonical: "Flipkart", patterns: [kw("Flipkart")] },
  { canonical: "Razorpay", patterns: [kw("Razorpay")] },
  { canonical: "Swiggy", patterns: [kw("Swiggy")] },
  { canonical: "Zomato", patterns: [kw("Zomato")] },
  { canonical: "Blinkit", patterns: [kw("Blinkit"), kw("Grofers")] },
  { canonical: "Zepto", patterns: [kw("Zepto")] },
  { canonical: "PhonePe", patterns: [kw("PhonePe")] },
  { canonical: "Paytm", patterns: [kw("Paytm")] },
  { canonical: "CRED", patterns: [kwCaseSensitive("CRED")] },
  { canonical: "Groww", patterns: [kw("Groww")] },
  { canonical: "Zerodha", patterns: [kw("Zerodha")] },
  { canonical: "Juspay", patterns: [kw("Juspay")] },
  { canonical: "Smallcase", patterns: [kw("Smallcase")] },
  { canonical: "Postman", patterns: [kw("Postman")] },
  { canonical: "BrowserStack", patterns: [kw("BrowserStack")] },
  { canonical: "Freshworks", patterns: [kw("Freshworks")] },
  { canonical: "Zoho", patterns: [kw("Zoho")] },
  { canonical: "Chargebee", patterns: [kw("Chargebee")] },
  { canonical: "Hasura", patterns: [kw("Hasura")] },
  { canonical: "Sarvam AI", patterns: [kw("Sarvam AI"), kw("Sarvam")] },
  { canonical: "Krutrim", patterns: [kw("Krutrim")] },
  { canonical: "AI4Bharat", patterns: [kw("AI4Bharat")] },
  { canonical: "Atlan", patterns: [kw("Atlan")] },
  { canonical: "DevRev", patterns: [kw("DevRev")] },
  { canonical: "Sprinto", patterns: [kw("Sprinto")] },
  { canonical: "Atomicwork", patterns: [kw("Atomicwork")] },
  { canonical: "Zluri", patterns: [kw("Zluri")] },
  { canonical: "Last9", patterns: [kw("Last9")] },
  { canonical: "Decentro", patterns: [kw("Decentro")] },
  { canonical: "FinBox", patterns: [kw("FinBox")] },
  { canonical: "Meesho", patterns: [kw("Meesho")] },
  { canonical: "ShareChat", patterns: [kw("ShareChat")] },
  { canonical: "Dream11", patterns: [kw("Dream11")] },
  { canonical: "Rapido", patterns: [kw("Rapido")] },
  { canonical: "Porter", patterns: [kw("Porter")] },
  { canonical: "Ultrahuman", patterns: [kw("Ultrahuman")] },
  { canonical: "Pocket FM", patterns: [kw("Pocket FM")] },
  { canonical: "Kuku FM", patterns: [kw("Kuku FM")] },
  { canonical: "Scaler", patterns: [kw("Scaler"), kw("InterviewBit")] },
  { canonical: "Topmate", patterns: [kw("Topmate")] },
  { canonical: "Weekday", patterns: [kw("Weekday")] },
  { canonical: "Cutshort", patterns: [kw("Cutshort")] },
  { canonical: "Udaan", patterns: [kw("Udaan")] },
  { canonical: "Ola", patterns: [kw("Ola Electric"), kw("Ola Cabs"), kwCaseSensitive("Ola")] },
  { canonical: "Unacademy", patterns: [kw("Unacademy")] },
  { canonical: "Lenskart", patterns: [kw("Lenskart")] },
  { canonical: "Nykaa", patterns: [kw("Nykaa")] },
  { canonical: "Urban Company", patterns: [kw("Urban Company"), kw("UrbanClap")] },
  { canonical: "InMobi", patterns: [kw("InMobi")] },
  { canonical: "Myntra", patterns: [kw("Myntra")] },
  { canonical: "Setu", patterns: [kw("Setu")] },
  { canonical: "Cashfree", patterns: [kw("Cashfree")] },
  { canonical: "BharatPe", patterns: [kw("BharatPe")] },
  { canonical: "Slice", patterns: [kwCaseSensitive("Slice")] },
  { canonical: "Khatabook", patterns: [kw("Khatabook")] },
  { canonical: "ClearTax", patterns: [kw("ClearTax")] },
  { canonical: "Druva", patterns: [kw("Druva")] },
  { canonical: "Icertis", patterns: [kw("Icertis")] },
  { canonical: "Mindtickle", patterns: [kw("Mindtickle")] },
  { canonical: "Appsmith", patterns: [kw("Appsmith")] },
  { canonical: "Composio", patterns: [kw("Composio")] },
  { canonical: "Portkey", patterns: [kw("Portkey")] },
  { canonical: "TrueFoundry", patterns: [kw("TrueFoundry")] },
  { canonical: "Rocketlane", patterns: [kw("Rocketlane")] },

  // Global Tech, AI, Infra & Quant
  { canonical: "Google", patterns: [kw("Google"), kw("Google Cloud"), kw("Google Research")] },
  { canonical: "Microsoft", patterns: [kw("Microsoft"), kw("Microsoft Research")] },
  { canonical: "Amazon", patterns: [kw("Amazon"), kw("Amazon India")] },
  { canonical: "Meta", patterns: [kwCaseSensitive("Meta"), kw("Facebook")] },
  { canonical: "Apple", patterns: [kw("Apple")] },
  { canonical: "Netflix", patterns: [kw("Netflix")] },
  { canonical: "Uber", patterns: [kw("Uber")] },
  { canonical: "Stripe", patterns: [kw("Stripe")] },
  { canonical: "Nvidia", patterns: [kw("Nvidia")] },
  { canonical: "OpenAI", patterns: [kw("OpenAI")] },
  { canonical: "Anthropic", patterns: [kw("Anthropic")] },
  { canonical: "Adobe", patterns: [kw("Adobe")] },
  { canonical: "Salesforce", patterns: [kw("Salesforce")] },
  { canonical: "Atlassian", patterns: [kw("Atlassian")] },
  { canonical: "LinkedIn", patterns: [kw("LinkedIn")] },
  { canonical: "Sprinklr", patterns: [kw("Sprinklr")] },
  { canonical: "Rubrik", patterns: [kw("Rubrik")] },
  { canonical: "Cohesity", patterns: [kw("Cohesity")] },
  { canonical: "Nutanix", patterns: [kw("Nutanix")] },
  { canonical: "Databricks", patterns: [kw("Databricks")] },
  { canonical: "Confluent", patterns: [kw("Confluent")] },
  { canonical: "Cloudflare", patterns: [kw("Cloudflare")] },
  { canonical: "Cisco", patterns: [kw("Cisco")] },
  { canonical: "Oracle", patterns: [kw("Oracle")] },
  { canonical: "Qualcomm", patterns: [kw("Qualcomm")] },
  { canonical: "Intel", patterns: [kw("Intel")] },
  { canonical: "Samsung Research", patterns: [kw("Samsung Research"), kw("Samsung R&D")] },
  { canonical: "IBM", patterns: [kwCaseSensitive("IBM")] },
  { canonical: "ThoughtWorks", patterns: [kw("ThoughtWorks")] },
  { canonical: "Goldman Sachs", patterns: [kw("Goldman Sachs")] },
  { canonical: "Morgan Stanley", patterns: [kw("Morgan Stanley")] },
  { canonical: "JPMorgan", patterns: [kw("JPMorgan"), kw("JP Morgan")] },
  { canonical: "D. E. Shaw", patterns: [kw("D. E. Shaw"), kw("DE Shaw")] },
  { canonical: "Tower Research", patterns: [kw("Tower Research")] },
  { canonical: "Jane Street", patterns: [kw("Jane Street")] },
  { canonical: "McKinsey", patterns: [kw("McKinsey")] },
  { canonical: "BCG", patterns: [kwCaseSensitive("BCG"), kw("Boston Consulting Group")] },
  { canonical: "Bain & Company", patterns: [kw("Bain & Company"), kw("Bain & Co")] },
  { canonical: "UIDAI", patterns: [kwCaseSensitive("UIDAI")] },
];

const LOCATION_TAXONOMY: PatternEntry[] = [
  { canonical: "Bengaluru", patterns: [kw("Bengaluru"), kw("Bangalore"), kw("BLR")] },
  { canonical: "Delhi NCR", patterns: [kw("Delhi NCR"), kw("New Delhi"), kw("Gurugram"), kw("Gurgaon"), kw("Noida"), kw("Delhi")] },
  { canonical: "Mumbai", patterns: [kw("Mumbai"), kw("Navi Mumbai"), kw("Bombay")] },
  { canonical: "Hyderabad", patterns: [kw("Hyderabad")] },
  { canonical: "Pune", patterns: [kw("Pune")] },
  { canonical: "Chennai", patterns: [kw("Chennai")] },
  { canonical: "Kolkata", patterns: [kw("Kolkata")] },
  { canonical: "Ahmedabad", patterns: [kw("Ahmedabad")] },
  { canonical: "Jaipur", patterns: [kw("Jaipur")] },
  { canonical: "Kochi", patterns: [kw("Kochi")] },
  { canonical: "Remote", patterns: [kw("Remote")] },
  { canonical: "San Francisco", patterns: [kw("San Francisco"), kw("Bay Area")] },
  { canonical: "Singapore", patterns: [kw("Singapore")] },
  { canonical: "London", patterns: [kw("London")] },
];

const INTEREST_TAXONOMY: PatternEntry[] = [
  { canonical: "Applied AI", patterns: [kw("Applied AI"), kw("Generative AI"), kw("GenAI"), kw("LLMs"), kw("AI products")] },
  { canonical: "Consumer AI", patterns: [kw("Consumer AI"), kw("Consumer tech"), kw("Consumer apps")] },
  { canonical: "Voice AI", patterns: [kw("Voice AI"), kw("Speech"), kw("Vernacular AI"), kw("Indian languages"), kw("Multilingual")] },
  { canonical: "AI Agents", patterns: [kw("AI Agents"), kw("Agentic"), kw("Autonomous workflows")] },
  { canonical: "Developer Tools", patterns: [kw("Developer Tools"), kw("DevTools"), kw("DX"), kw("CLI tools"), kw("SDKs")] },
  { canonical: "Fintech", patterns: [kw("Fintech"), kw("Payments"), kw("UPI"), kw("Banking"), kw("WealthTech"), kw("Lending")] },
  { canonical: "B2B SaaS", patterns: [kw("B2B SaaS"), kw("SaaS"), kw("Enterprise software"), kw("Workflow automation")] },
  { canonical: "Distributed Systems", patterns: [kw("Distributed Systems"), kw("High-scale"), kw("Low-latency"), kw("Infrastructure")] },
  { canonical: "Open Source", patterns: [kw("Open Source"), kw("Open-Source"), kw("OSS")] },
  { canonical: "Quick-Commerce", patterns: [kw("Quick-Commerce"), kw("Quick Commerce"), kw("Logistics"), kw("Supply Chain")] },
  { canonical: "Observability", patterns: [kw("Observability"), kw("Reliability"), kw("SRE"), kw("Telemetry")] },
  { canonical: "Data Infrastructure", patterns: [kw("Data Infrastructure"), kw("Data Catalog"), kw("Analytics"), kw("Data Engineering")] },
  { canonical: "Product Engineering", patterns: [kw("Product Engineering"), kw("0-to-1"), kw("0 to 1"), kw("Founding")] },
  { canonical: "Career-Tech", patterns: [kw("Career-Tech"), kw("EdTech"), kw("Hiring"), kw("Recruiting"), kw("Creator Economy")] },
  { canonical: "HealthTech", patterns: [kw("HealthTech"), kw("Wearables"), kw("Metabolic Health"), kw("BioTech")] },
  { canonical: "Security & Compliance", patterns: [kw("Security"), kw("Compliance"), kw("SOC2"), kw("Zero Trust")] },
  { canonical: "Local-First Software", patterns: [kw("Local-First"), kw("Local First"), kw("Offline-first")] },
];

const ROLE_TAXONOMY: PatternEntry[] = [
  { canonical: "Founding Engineer", patterns: [kw("Founding Engineer"), kw("Founding Full-Stack"), kw("Founding Full Stack"), kw("0-to-1 Engineer")] },
  { canonical: "Full-Stack Engineer", patterns: [kw("Full-Stack"), kw("Full Stack"), kw("Fullstack")] },
  { canonical: "AI / ML Engineer", patterns: [kw("AI Engineer"), kw("ML Engineer"), kw("Machine Learning Engineer"), kw("Applied AI Engineer"), kw("LLM Engineer")] },
  { canonical: "Backend Engineer", patterns: [kw("Backend Engineer"), kw("Back-end Engineer"), kw("Systems Engineer"), kw("Platform Engineer")] },
  { canonical: "Frontend Engineer", patterns: [kw("Frontend Engineer"), kw("Front-end Engineer"), kw("UI Engineer"), kw("Design Engineer")] },
  { canonical: "Product Engineer", patterns: [kw("Product Engineer")] },
  { canonical: "Mobile Engineer", patterns: [kw("Mobile Engineer"), kw("iOS Engineer"), kw("Android Engineer"), kw("React Native Engineer")] },
  { canonical: "Infrastructure / DevOps Engineer", patterns: [kw("Infrastructure Engineer"), kw("DevOps Engineer"), kw("SRE"), kw("Site Reliability")] },
  { canonical: "Data Engineer", patterns: [kw("Data Engineer"), kw("Analytics Engineer")] },
  { canonical: "Software Engineer", patterns: [kw("Software Engineer"), kw("SDE"), kw("SWE")] },
];

// ---------------------------------------------------------------------------
// 3. Section Splitting & Heuristic Extractors
// ---------------------------------------------------------------------------

interface SectionMap {
  header: string;
  experience: string;
  education: string;
  projects: string;
  skills: string;
  summary: string;
  other: string;
}

const SECTION_HEADINGS: { key: keyof SectionMap; pattern: RegExp }[] = [
  {
    key: "summary",
    pattern: /^(?:summary|about(?:\s+me)?|profile|objective|bio)\s*:?$/i,
  },
  {
    key: "experience",
    pattern:
      /^(?:work\s+experience|experience|employment(?:\s+history)?|internships?|professional\s+experience)\s*:?$/i,
  },
  {
    key: "education",
    pattern: /^(?:education|academics?|academic\s+background)\s*:?$/i,
  },
  {
    key: "projects",
    pattern:
      /^(?:projects?|selected\s+projects?|key\s+projects?|personal\s+projects?|open\s+source(?:\s+&\s+projects?)?|side\s+projects?)\s*:?$/i,
  },
  {
    key: "skills",
    pattern:
      /^(?:skills?|technical\s+skills?|tech\s+stack|technologies|tools\s+&\s+technologies)\s*:?$/i,
  },
];

const INLINE_SECTION_HEADINGS: { key: keyof SectionMap; pattern: RegExp }[] = [
  {
    key: "summary",
    pattern: /^(?:summary|about(?:\s+me)?|profile|objective|bio)\s*:\s*(.+)$/i,
  },
  {
    key: "experience",
    pattern:
      /^(?:work\s+experience|experience|employment(?:\s+history)?|internships?|professional\s+experience)\s*:\s*(.+)$/i,
  },
  {
    key: "education",
    pattern: /^(?:education|academics?|academic\s+background)\s*:\s*(.+)$/i,
  },
  {
    key: "projects",
    pattern:
      /^(?:projects?|selected\s+projects?|key\s+projects?|personal\s+projects?|open\s+source(?:\s+&\s+projects?)?|side\s+projects?)\s*:\s*(.+)$/i,
  },
  {
    key: "skills",
    pattern:
      /^(?:skills?|technical\s+skills?|tech\s+stack|technologies|tools\s+&\s+technologies)\s*:\s*(.+)$/i,
  },
];

function splitSections(text: string): SectionMap {
  const sections: SectionMap = {
    header: "",
    experience: "",
    education: "",
    projects: "",
    skills: "",
    summary: "",
    other: "",
  };

  const lines = text.split("\n");
  let current: keyof SectionMap = "header";

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      sections[current] += "\n";
      continue;
    }

    // Check if the line is a markdown heading or uppercase/standalone section header
    const cleanHeading = trimmed.replace(/^#+\s*/, "").replace(/[*_]/g, "").trim();
    let matchedSection: keyof SectionMap | null = null;
    let inlineRemainder: string | null = null;

    if (cleanHeading.length <= 42) {
      for (const def of SECTION_HEADINGS) {
        if (def.pattern.test(cleanHeading)) {
          matchedSection = def.key;
          break;
        }
      }
      if (
        !matchedSection &&
        /^(?:achievements?|awards?|publications?|certifications?|positions?\s+of\s+responsibility|extracurriculars?)\s*:?$/i.test(
          cleanHeading
        )
      ) {
        matchedSection = "other";
      }
    }

    if (!matchedSection) {
      for (const def of INLINE_SECTION_HEADINGS) {
        const inlineMatch = cleanHeading.match(def.pattern);
        if (inlineMatch) {
          matchedSection = def.key;
          inlineRemainder = inlineMatch[1].trim();
          break;
        }
      }
    }

    if (matchedSection) {
      current = matchedSection;
      if (inlineRemainder) {
        sections[current] += `${inlineRemainder}\n`;
      }
      continue;
    }

    sections[current] += `${trimmed}\n`;
  }

  return sections;
}

function stripUrlsAndEmails(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/(?:www\.)?(?:linkedin|github|twitter|x)\.com\/\S+/gi, " ")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, " ");
}

function matchTaxonomy(text: string, taxonomy: PatternEntry[]): string[] {
  const found: string[] = [];
  for (const item of taxonomy) {
    if (item.patterns.some((p) => p.test(text))) {
      found.push(item.canonical);
    }
  }
  return uniqueStrings(found);
}

function extractEmail(text: string): string {
  const direct = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  if (direct) return direct[0].toLowerCase();

  // Recover emails split by PDF text-run spacing around "@" or "."
  const spaced = text.match(
    /([A-Za-z0-9._%+-]+)\s*@\s*([A-Za-z0-9-]+(?:\s*\.\s*[A-Za-z0-9-]+)+)/
  );
  if (spaced) {
    const candidate = `${spaced[1]}@${spaced[2].replace(/\s+/g, "")}`.toLowerCase();
    if (z.email().safeParse(candidate).success) return candidate;
  }
  return "";
}

function extractName(text: string, email: string): string {
  const lines = text
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").replace(/[*_]/g, "").trim())
    .filter(Boolean);

  for (const line of lines.slice(0, 6)) {
    // Skip lines that are clearly contact info, URLs, or section headings
    if (
      /@|https?:\/\/|linkedin\.com|github\.com|\+91|\d{5,}/i.test(line) ||
      SECTION_HEADINGS.some((h) => h.pattern.test(line))
    ) {
      continue;
    }

    // Handle "Name — Headline" or "Name | Role"
    const primarySegment = line.split(/[|—–•]/)[0].trim();
    const words = primarySegment.split(/\s+/).filter(Boolean);

    if (
      words.length >= 2 &&
      words.length <= 4 &&
      primarySegment.length <= 48 &&
      words.every((w) => /^[A-Z][A-Za-z'.-]*$/.test(w))
    ) {
      // Avoid mistaking a known company or city or role title for a person name
      const lower = primarySegment.toLowerCase();
      if (
        !/(engineer|developer|resume|curriculum|vitae|profile|summary|experience|education|bengaluru|bangalore|mumbai|delhi|hyderabad)/i.test(
          lower
        )
      ) {
        return primarySegment;
      }
    }
  }

  if (email) {
    const local = email.split("@")[0];
    const formatted = local
      .replace(/[._-]+/g, " ")
      .replace(/\d+/g, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
    if (formatted.length >= 2) return formatted;
  }

  return "Candidate";
}

function extractDegreeSuffix(contextLine: string): string {
  const degreeMatch = contextLine.match(
    /\b(B\.?\s*Tech|B\.?\s*E\.?|M\.?\s*Tech|M\.?\s*S\.?|B\.?\s*S\.?|MBA|Ph\.?\s*D\.?|Dual\s+Degree|B\.?\s*Sc\.?|M\.?\s*Sc\.?)\b/i
  );
  const majorMatch = contextLine.match(
    /\b(Computer\s+Science(?:\s+&\s+Engineering)?|CSE|CS|Electrical\s+Engineering|ECE|EE|Mathematics\s+&\s+Computing|Data\s+Science|Artificial\s+Intelligence|Information\s+Technology|IT|Software\s+Engineering|Mechanical\s+Engineering)\b/i
  );

  if (!degreeMatch) return "";

  const normalizedDegree = degreeMatch[1]
    .replace(/\s+/g, " ")
    .replace(/^b\.?\s*tech$/i, "B.Tech")
    .replace(/^b\.?\s*e\.?$/i, "B.E.")
    .replace(/^m\.?\s*tech$/i, "M.Tech")
    .replace(/^m\.?\s*s\.?$/i, "M.S.")
    .replace(/^b\.?\s*s\.?$/i, "B.S.")
    .replace(/^ph\.?\s*d\.?$/i, "Ph.D.")
    .replace(/^mba$/i, "MBA");

  if (majorMatch) {
    const major = majorMatch[1]
      .replace(/Computer\s+Science(?:\s+&\s+Engineering)?/i, "CS")
      .replace(/^CSE$/i, "CS");
    return ` (${normalizedDegree} ${major})`;
  }

  return ` (${normalizedDegree})`;
}

function extractEducation(text: string, educationSection: string): string[] {
  const results: string[] = [];
  const eduLines = educationSection
    .split("\n")
    .map((l) => stripUrlsAndEmails(l).trim())
    .filter(Boolean);
  const allSanitizedLines = text
    .split("\n")
    .map((l) => stripUrlsAndEmails(l).trim())
    .filter(Boolean);

  const hasDedicatedEducation = eduLines.length > 0;

  for (const inst of INSTITUTION_TAXONOMY) {
    // Prefer matching inside the dedicated Education section when present
    let sourceLines = eduLines;
    let matchedLineIdx = eduLines.findIndex((line) =>
      inst.patterns.some((p) => p.test(line))
    );

    if (matchedLineIdx === -1 && !hasDedicatedEducation) {
      sourceLines = allSanitizedLines;
      matchedLineIdx = allSanitizedLines.findIndex((line) =>
        inst.patterns.some((p) => p.test(line))
      );
    }

    if (matchedLineIdx !== -1) {
      const context = [
        sourceLines[matchedLineIdx],
        sourceLines[matchedLineIdx + 1] ?? "",
      ].join(" ");
      const suffix = extractDegreeSuffix(context);
      results.push(`${inst.canonical}${suffix}`);
    }
  }

  // Fallback scan inside Education section for unlisted colleges/universities
  if (results.length === 0 && eduLines.length > 0) {
    for (const rawLine of eduLines) {
      const line = rawLine.replace(/^[-•*]\s*/, "").trim();
      if (
        /(university|institute|college|school\s+of|academy)/i.test(line) &&
        line.length <= 120
      ) {
        results.push(line.replace(/\s*\|\s*20\d{2}.*$/, "").trim());
      }
    }
  }

  return uniqueStrings(results);
}

const NON_EMPLOYER_PRODUCT_PHRASES =
  /\b(?:google\s+(?:fonts|analytics|maps|colab|sheets|docs|drive|play|search|ads|chrome|meet|calendar)|apple\s+(?:silicon|pay|watch|store|music|tv|pencils?)|amazon\s+(?:s3|ec2|ecs|eks|rds|sqs|sns|ses|bedrock|dynamodb|web\s+services)|microsoft\s+(?:word|excel|office|powerpoint|teams|azure)|cloudflare\s+(?:workers|pages|r2|d1)|stripe\s+(?:api|checkout|webhooks?|connect)|razorpay\s+(?:api|checkout|webhooks?)|linkedin\s+profile)\b/gi;

const ASPIRATIONAL_LINE_REGEX =
  /\b(?:seeking|looking\s+for|targeting|interested\s+in|applying\s+to|want\s+to\s+join|aspiring\s+to)\b/i;

function stripCompanyNoise(text: string): string {
  return stripUrlsAndEmails(text)
    .replace(NON_EMPLOYER_PRODUCT_PHRASES, " ")
    .split("\n")
    .filter((line) => !ASPIRATIONAL_LINE_REGEX.test(line))
    .join("\n");
}

function extractPastCompanies(
  text: string,
  experienceSection: string,
  educationEntries: string[],
  summarySection = ""
): string[] {
  const educationLower = educationEntries.join(" ").toLowerCase();
  const companies: string[] = [];

  const hasExperienceSection = experienceSection.trim().length > 0;
  // Scope KNOWN_COMPANIES strictly to Experience when present; otherwise strip summary/objective & product mentions
  const fallbackWithoutSummary = summarySection.trim()
    ? text.replace(summarySection, " ")
    : text;
  const companySearchText = stripCompanyNoise(
    hasExperienceSection ? experienceSection : fallbackWithoutSummary
  );

  for (const entry of KNOWN_COMPANIES) {
    if (entry.patterns.some((p) => p.test(companySearchText))) {
      // Avoid mistaking "Scaler School of Technology" in education for Scaler employment unless in experience
      if (
        entry.canonical === "Scaler" &&
        educationLower.includes("scaler school") &&
        !entry.patterns.some((p) => p.test(experienceSection))
      ) {
        continue;
      }
      companies.push(entry.canonical);
    }
  }

  // 2. Heuristic role-at-company extraction from experience section (catches unlisted startups)
  const expText = hasExperienceSection
    ? stripCompanyNoise(experienceSection)
    : stripCompanyNoise(fallbackWithoutSummary);
  const expLines = expText
    .split("\n")
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);

  const roleKeywords =
    /(?:engineer|developer|intern|founder|co-founder|cto|lead|architect|manager|analyst|scientist|researcher|sde|swe)/i;

  for (const line of expLines) {
    if (line.length > 110) continue;

    // Pattern A: "Software Engineer at Acme Labs" or "Intern @ FinStack"
    const atMatch = line.match(
      /(?:engineer|developer|intern|lead|architect|sde|swe|researcher|designer|manager|scientist)\s+(?:at|@)\s+([A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,2})/i
    );
    if (atMatch) {
      const candidate = cleanCompanyCandidate(atMatch[1]);
      if (candidate) companies.push(candidate);
    }

    // Pattern B: "Acme Labs — Founding Engineer" OR "Founding Engineer — Stealth AI Labs"
    const sepMatch = line.match(
      /^([A-Za-z0-9&.'\s/+()-]{2,55}?)\s*(?:[—–|]|\s-\s)\s*(.+)$/
    );
    if (sepMatch) {
      const left = sepMatch[1].trim();
      const right = sepMatch[2].split(/[|]/)[0].replace(/,\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|\d{4}).*$/i, "").trim();
      if (
        roleKeywords.test(right) &&
        !roleKeywords.test(left) &&
        /^[A-Z]/.test(left)
      ) {
        const candidate = cleanCompanyCandidate(left);
        if (candidate) companies.push(candidate);
      } else if (
        roleKeywords.test(left) &&
        !roleKeywords.test(right) &&
        /^[A-Z]/.test(right)
      ) {
        const candidate = cleanCompanyCandidate(right);
        if (candidate) companies.push(candidate);
      }
    }

    // Pattern C: "Ex-Company"
    const exMatches = line.matchAll(
      /\bEx-([A-Z][A-Za-z0-9&.-]*(?:\s+[A-Z][A-Za-z0-9&.-]*)?)\b/g
    );
    for (const m of exMatches) {
      const candidate = cleanCompanyCandidate(m[1]);
      if (candidate) companies.push(candidate);
    }
  }

  return uniqueStrings(companies).slice(0, 12);
}

const COMPANY_STOPWORDS = new Set([
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
  "present",
  "current",
  "remote",
  "bengaluru",
  "bangalore",
  "mumbai",
  "delhi",
  "hyderabad",
  "pune",
  "india",
  "summary",
  "experience",
  "education",
  "projects",
  "skills",
  "intern",
  "internship",
  "full",
  "time",
  "part",
  "summer",
  "winter",
]);

function cleanCompanyCandidate(raw: string): string | null {
  const cleaned = raw
    .replace(/\s*\(.*?\)\s*/g, " ")
    .replace(/[,.;:]+$/, "")
    .trim();
  if (cleaned.length < 2 || cleaned.length > 40) return null;
  const lower = cleaned.toLowerCase();
  if (COMPANY_STOPWORDS.has(lower)) return null;
  if (/^\d{4}/.test(cleaned)) return null;
  if (/(university|institute|college|iit\s|nit\s|iiit|bits\s)/i.test(lower)) {
    return null;
  }
  return cleaned;
}

const BULLET_REGEX = /^[-•*]\s+/;

/** PDF text wraps long bullets onto a new line ("…delivery and" / "sub-second latency."). */
function isWrappedContinuation(line: string): boolean {
  if (/^[a-z(]/.test(line)) return true;
  return /[.;,]$/.test(line) && line.split(/\s+/).length <= 4 && !/[—–:|]/.test(line);
}

/** "AegisStore – Self-Healing Storage | TypeScript, Redis GitHub" -> "AegisStore – Self-Healing Storage" */
function stripProjectLabels(line: string): string {
  let out = line;
  // Trailing link labels left behind by PDF hyperlinks
  for (let i = 0; i < 3; i++) {
    out = out.replace(/\s*[|·•]?\s*\b(?:github|live|demo|link|website|code|repo)\s*$/i, "").trim();
  }
  // Drop the "| tech, stack" tail when there is a real description before it
  const [head] = out.split(/\s+\|\s+/);
  return head.trim().length >= 3 ? head.trim() : out;
}

function extractProjects(text: string, projectsSection: string): string[] {
  const projects: string[] = [];

  if (projectsSection.trim()) {
    const lines = projectsSection
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    // Bullets and the wrapped lines that continue them belong to the project above
    const skipProjectBody = (from: number) => {
      let j = from;
      while (j < lines.length && (BULLET_REGEX.test(lines[j]) || isWrappedContinuation(lines[j]))) j++;
      return j;
    };

    let i = 0;
    while (i < lines.length && projects.length < 6) {
      const line = lines[i];
      const isBullet = BULLET_REGEX.test(line);

      if (!isBullet && isWrappedContinuation(line)) {
        i++;
        continue;
      }

      if (!isBullet) {
        // Likely a project title line, possibly with "Title — desc" or "Title | Tech" followed by bullet description
        const cleanedTitle = stripProjectLabels(
          line
            .replace(/^#+\s*/, "")
            .replace(/[*_]/g, "")
            .replace(/https?:\/\/\S+/g, "")
            .trim()
        );

        // Check if title already includes a description via dash/colon
        const inlineMatch = cleanedTitle.match(/^([^:—–|]{3,55})\s*[:—–]\s*(.{12,180})$/);
        if (inlineMatch) {
          projects.push(`${inlineMatch[1].trim()} — ${inlineMatch[2].trim()}`);
          i = skipProjectBody(i + 1);
          continue;
        }

        // Otherwise attach the next bullet or line as the 1-line description
        const nextLine = lines[i + 1];
        if (nextLine && cleanedTitle.length >= 3 && cleanedTitle.length <= 75) {
          const desc = nextLine.replace(/^[-•*]\s+/, "").trim();
          const titleOnly = cleanedTitle.split("|")[0].trim();
          projects.push(
            desc.length > 0 ? `${titleOnly} — ${truncate(desc, 130)}` : titleOnly
          );
          i = skipProjectBody(i + 2);
          continue;
        }

        if (cleanedTitle.length >= 6) {
          projects.push(truncate(cleanedTitle, 140));
        }
        i++;
      } else {
        const cleanBullet = line.replace(/^[-•*]\s+/, "").trim();
        if (cleanBullet.length >= 12) {
          projects.push(truncate(cleanBullet, 140));
        }
        i++;
      }
    }
  }

  // Fallback if no explicit Projects section: pull "Built ..." / "Shipped ..." highlights
  if (projects.length === 0) {
    const lines = text
      .split("\n")
      .map((l) => l.replace(/^[-•*]\s*/, "").trim())
      .filter(Boolean);
    for (const line of lines) {
      if (
        /^(?:built|created|developed|shipped|architected|launched|authored)\s+/i.test(
          line
        ) &&
        line.length >= 20
      ) {
        projects.push(truncate(line, 140));
        if (projects.length >= 4) break;
      }
    }
  }

  return uniqueStrings(projects).slice(0, 6);
}

function extractLocation(text: string, headerSection: string): string {
  // Prioritize location mentioned in the header/contact area
  const headerMatches = matchTaxonomy(headerSection, LOCATION_TAXONOMY);
  if (headerMatches.length > 0) return headerMatches[0];

  const fullMatches = matchTaxonomy(text, LOCATION_TAXONOMY);
  return fullMatches[0] ?? "";
}

function extractTargetStages(text: string): StartupStage[] {
  const found: StartupStage[] = [];
  if (/\bpre[-\s]?seed\b/i.test(text)) found.push("Pre-seed");
  if (
    /\bseed(?:[-\s]+(?:stage|round|startups?|funded)|(?:\s*(?:\/|,|&|\bor\b)\s*series))\b/i.test(
      text
    ) ||
    /\bpre[-\s]?seed\s*(?:\/|,|&|\bor\b)\s*seed\b/i.test(text)
  ) {
    found.push("Seed");
  }
  if (/\bseries\s*a\b/i.test(text)) found.push("Series A");
  if (/\bseries\s*b\b/i.test(text)) found.push("Series B");
  if (/\bgrowth[-\s]+(?:stage|round|startups?)\b/i.test(text)) found.push("Growth");
  if (/\bbootstrapped\b/i.test(text)) found.push("Bootstrapped");

  if (found.length === 0 && /\bearly[-\s]?stage\b/i.test(text)) {
    return ["Pre-seed", "Seed", "Series A"];
  }

  const valid = found.filter((s): s is StartupStage =>
    (STARTUP_STAGES as readonly string[]).includes(s)
  );
  return valid.length > 0 ? valid : ["Seed", "Series A"];
}

function extractTargetRoles(
  text: string,
  headerSection: string,
  skills: string[]
): string[] {
  const headerRoles = matchTaxonomy(headerSection, ROLE_TAXONOMY);
  const fullRoles = matchTaxonomy(text, ROLE_TAXONOMY);
  const combined = uniqueStrings([...headerRoles, ...fullRoles]);

  if (combined.length > 0) {
    return combined.slice(0, 4);
  }

  // Infer sensible defaults strictly from extracted skills
  const inferred: string[] = [];
  const skillSet = new Set(skills.map((s) => s.toLowerCase()));
  const hasFrontend =
    skillSet.has("react") || skillSet.has("next.js") || skillSet.has("vue.js");
  const hasBackend =
    skillSet.has("node.js") ||
    skillSet.has("go") ||
    skillSet.has("python") ||
    skillSet.has("postgresql");
  const hasAi =
    skillSet.has("llms") ||
    skillSet.has("pytorch") ||
    skillSet.has("rag") ||
    skillSet.has("voice ai");

  if (hasFrontend && hasBackend) inferred.push("Full-Stack Engineer");
  if (hasAi) inferred.push("AI / ML Engineer");
  if (hasBackend && !hasFrontend) inferred.push("Backend Engineer");
  if (hasFrontend && !hasBackend) inferred.push("Frontend Engineer");
  if (inferred.length === 0) inferred.push("Software Engineer");

  return inferred;
}

function extractHeadline(
  headerSection: string,
  name: string,
  roles: string[],
  education: string[],
  companies: string[]
): string {
  const lines = headerSection
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").replace(/[*_]/g, "").trim())
    .filter(Boolean);

  for (const line of lines.slice(0, 4)) {
    if (line === name) continue;
    if (/@|https?:\/\/|linkedin\.com|github\.com|\+91|\d{6,}/i.test(line)) {
      continue;
    }
    if (
      /^(?:education|experience|skills?|projects?|summary|objective|contact|email|phone|location|address|languages?|certifications?)\s*:/i.test(
        line
      )
    ) {
      continue;
    }
    if (line.length >= 10 && line.length <= 95) {
      return line;
    }
  }

  const parts: string[] = [];
  if (roles[0]) parts.push(roles[0]);
  if (companies[0]) parts.push(`Ex-${companies[0]}`);
  if (education[0]) parts.push(education[0].replace(/\s*\([^)]+\)$/, ""));

  return parts.length > 0 ? parts.join(" · ") : "Software Builder";
}

function extractSummary(
  summarySection: string,
  profileParts: {
    roles: string[];
    education: string[];
    companies: string[];
    skills: string[];
    projects: string[];
  }
): string {
  const cleanSummary = summarySection
    .split("\n")
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();

  if (cleanSummary.length >= 25) {
    return truncate(cleanSummary, 320);
  }

  // Synthesize a strictly grounded summary from extracted facts
  const clauses: string[] = [];
  if (profileParts.roles[0]) {
    clauses.push(`${profileParts.roles[0]}`);
  }
  if (profileParts.education[0]) {
    clauses.push(`from ${profileParts.education[0]}`);
  }
  if (profileParts.companies.length > 0) {
    clauses.push(`with experience at ${profileParts.companies.slice(0, 2).join(" and ")}`);
  }

  const firstSentence =
    clauses.length > 0
      ? `${clauses.join(" ")}.`
      : "Builder targeting high-growth Indian startups.";

  const secondSentence =
    profileParts.skills.length > 0
      ? ` Core stack includes ${profileParts.skills.slice(0, 6).join(", ")}.`
      : "";

  return `${firstSentence}${secondSentence}`.trim();
}

function buildExtractedFacts(profile: {
  education: string[];
  pastCompanies: string[];
  skills: string[];
  projects: string[];
  interests: string[];
  location: string;
  targetRoles: string[];
}): string[] {
  const facts: string[] = [];

  if (profile.education.length > 0) {
    facts.push(`Education: ${profile.education.slice(0, 2).join(", ")}`);
  }
  if (profile.pastCompanies.length > 0) {
    facts.push(
      `Experience: ${profile.pastCompanies
        .slice(0, 3)
        .map((c) => `Ex-${c}`)
        .join(", ")}`
    );
  }
  if (profile.skills.length > 0) {
    facts.push(`Core stack: ${profile.skills.slice(0, 6).join(", ")}`);
  }
  if (profile.projects.length > 0) {
    facts.push(`Project: ${truncate(profile.projects[0], 95)}`);
  }
  if (profile.interests.length > 0) {
    facts.push(`Interests: ${profile.interests.slice(0, 4).join(", ")}`);
  }
  if (profile.targetRoles.length > 0) {
    facts.push(`Target roles: ${profile.targetRoles.slice(0, 2).join(", ")}`);
  }
  if (profile.location) {
    facts.push(`Location: ${profile.location}`);
  }

  return uniqueStrings(facts);
}

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

// ---------------------------------------------------------------------------
// 4. Main Zero-Key Deterministic Extractor
// ---------------------------------------------------------------------------

/**
 * Extract a validated, structured `UserProfile` from raw CV/resume text without any paid API keys.
 * Optional `overrides` (e.g., from onboarding Q&A answers) merge cleanly and take precedence.
 */
export function extractProfileFromText(
  rawText: string,
  overrides?: Partial<UserProfile>
): UserProfile {
  const cleaned = normalizeExtractedText(rawText ?? "");
  const sections = splitSections(cleaned);

  const email = extractEmail(cleaned);
  const name = extractName(cleaned, email);
  const education = extractEducation(cleaned, sections.education);
  const pastCompanies = extractPastCompanies(
    cleaned,
    sections.experience,
    education,
    sections.summary
  );
  const skills = matchTaxonomy(cleaned, SKILL_TAXONOMY);
  const interests = matchTaxonomy(cleaned, INTEREST_TAXONOMY);
  const projects = extractProjects(cleaned, sections.projects);
  const location = extractLocation(cleaned, sections.header);
  const targetRoles = extractTargetRoles(cleaned, sections.header, skills);
  const targetStages = extractTargetStages(cleaned);
  const headline = extractHeadline(
    sections.header,
    name,
    targetRoles,
    education,
    pastCompanies
  );
  const summary = extractSummary(sections.summary, {
    roles: targetRoles,
    education,
    companies: pastCompanies,
    skills,
    projects,
  });

  // Merge user-provided overrides cleanly
  const mergedName = overrides?.name?.trim() || name;
  const rawEmail = overrides?.email?.trim() || email;
  const validEmail =
    rawEmail && z.email().safeParse(rawEmail).success ? rawEmail : "";

  const mergedEducation = overrides?.education?.length
    ? uniqueStrings([...overrides.education, ...education])
    : education;
  const mergedCompanies = overrides?.pastCompanies?.length
    ? uniqueStrings([...overrides.pastCompanies, ...pastCompanies])
    : pastCompanies;
  const mergedSkills = overrides?.skills?.length
    ? uniqueStrings([...overrides.skills, ...skills])
    : skills;
  const mergedInterests = overrides?.interests?.length
    ? uniqueStrings([...overrides.interests, ...interests])
    : interests;
  const mergedProjects = overrides?.projects?.length
    ? uniqueStrings([...overrides.projects, ...projects])
    : projects;
  const mergedTargetRoles = overrides?.targetRoles?.length
    ? uniqueStrings(overrides.targetRoles)
    : targetRoles;
  const mergedTargetStages = overrides?.targetStages?.length
    ? overrides.targetStages
    : targetStages;
  const mergedLocation = overrides?.location?.trim() || location;
  const mergedHeadline = overrides?.headline?.trim() || headline;
  const mergedSummary = overrides?.summary?.trim() || summary;

  const autoFacts = buildExtractedFacts({
    education: mergedEducation,
    pastCompanies: mergedCompanies,
    skills: mergedSkills,
    projects: mergedProjects,
    interests: mergedInterests,
    location: mergedLocation,
    targetRoles: mergedTargetRoles,
  });

  const mergedFacts = overrides?.extractedFacts?.length
    ? uniqueStrings([...overrides.extractedFacts, ...autoFacts])
    : autoFacts;

  return UserProfileSchema.parse({
    name: mergedName,
    email: validEmail,
    headline: mergedHeadline,
    location: mergedLocation,
    education: mergedEducation,
    pastCompanies: mergedCompanies,
    skills: mergedSkills,
    interests: mergedInterests,
    projects: mergedProjects,
    targetRoles: mergedTargetRoles,
    targetStages: mergedTargetStages,
    summary: mergedSummary,
    rawCvText: cleaned || overrides?.rawCvText,
    extractedFacts: mergedFacts,
  });
}

// ---------------------------------------------------------------------------
// 5. Optional Local Ollama / User-Supplied BYOK Enhancement (Safe Fallback)
// ---------------------------------------------------------------------------

const LlmEnhancementPatchSchema = z.object({
  headline: z.string().trim().optional(),
  location: z.string().trim().optional(),
  education: z.array(z.string().trim().min(1)).optional(),
  pastCompanies: z.array(z.string().trim().min(1)).optional(),
  skills: z.array(z.string().trim().min(1)).optional(),
  interests: z.array(z.string().trim().min(1)).optional(),
  projects: z.array(z.string().trim().min(1)).optional(),
  targetRoles: z.array(z.string().trim().min(1)).optional(),
  summary: z.string().trim().optional(),
  extractedFacts: z.array(z.string().trim().min(1)).optional(),
});

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  // Strip optional markdown ```json fences
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    const parsed = JSON.parse(unfenced);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try extracting the outermost {...} object
    const first = unfenced.indexOf("{");
    const last = unfenced.lastIndexOf("}");
    if (first !== -1 && last > first) {
      try {
        const parsed = JSON.parse(unfenced.slice(first, last + 1));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Optionally enrich a deterministically parsed `UserProfile` via local Ollama or a per-request BYOK
 * OpenAI-compatible endpoint (Groq / Gemini / OpenAI). Never reads hardcoded API keys and ALWAYS
 * falls back seamlessly to `baseProfile` on missing config, timeout, HTTP error, or malformed JSON.
 */
export async function enhanceProfileWithLLM(
  rawText: string,
  baseProfile: UserProfile,
  llmConfig?: LlmConfig
): Promise<UserProfile> {
  if (!llmConfig || llmConfig.provider === "none") {
    return baseProfile;
  }

  const parsedConfig = LlmConfigSchema.safeParse(llmConfig);
  if (!parsedConfig.success) {
    return baseProfile;
  }

  const config = parsedConfig.data;
  const timeoutMs = config.timeoutMs ?? 8000;
  const clippedCv = normalizeExtractedText(rawText).slice(0, 6000);
  if (!clippedCv) {
    return baseProfile;
  }

  const systemPrompt = [
    "You extract structured factual resume data into strict JSON.",
    "RULES:",
    "1. NEVER invent colleges, companies, metrics, or projects not explicitly present in the resume text.",
    "2. Return ONLY a JSON object with optional keys: headline, location, education, pastCompanies, skills, interests, projects, targetRoles, summary, extractedFacts.",
    "3. Keep project entries to concise 1-line 'Title — concrete summary' strings.",
  ].join("\n");

  const userPrompt = `Resume text:\n"""\n${clippedCv}\n"""\n\nExisting deterministic extraction:\n${JSON.stringify(
    {
      name: baseProfile.name,
      headline: baseProfile.headline,
      education: baseProfile.education,
      pastCompanies: baseProfile.pastCompanies,
      skills: baseProfile.skills,
      projects: baseProfile.projects,
    }
  )}\n\nReturn improved JSON strictly grounded in the resume text.`;

  try {
    const content =
      (await callChatJson(
        config,
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        { temperature: 0.1, defaultTimeoutMs: timeoutMs }
      )) ?? "";

    if (!content) return baseProfile;
    const rawObj = extractJsonObject(content);
    if (!rawObj) return baseProfile;

    const patchResult = LlmEnhancementPatchSchema.safeParse(rawObj);
    if (!patchResult.success) return baseProfile;
    const patch = patchResult.data;

    const merged = UserProfileSchema.safeParse({
      ...baseProfile,
      headline: patch.headline || baseProfile.headline,
      location: patch.location || baseProfile.location,
      education: patch.education?.length
        ? uniqueStrings([...baseProfile.education, ...patch.education])
        : baseProfile.education,
      pastCompanies: patch.pastCompanies?.length
        ? uniqueStrings([...baseProfile.pastCompanies, ...patch.pastCompanies])
        : baseProfile.pastCompanies,
      skills: patch.skills?.length
        ? uniqueStrings([...baseProfile.skills, ...patch.skills])
        : baseProfile.skills,
      interests: patch.interests?.length
        ? uniqueStrings([...baseProfile.interests, ...patch.interests])
        : baseProfile.interests,
      projects: patch.projects?.length
        ? uniqueStrings([...patch.projects, ...baseProfile.projects]).slice(0, 6)
        : baseProfile.projects,
      targetRoles: patch.targetRoles?.length
        ? uniqueStrings([...baseProfile.targetRoles, ...patch.targetRoles])
        : baseProfile.targetRoles,
      summary: patch.summary || baseProfile.summary,
      extractedFacts: patch.extractedFacts?.length
        ? uniqueStrings([
            ...patch.extractedFacts,
            ...baseProfile.extractedFacts,
          ]).slice(0, 10)
        : baseProfile.extractedFacts,
    });

    return merged.success ? merged.data : baseProfile;
  } catch {
    // Always fall back cleanly on network error, timeout, or invalid payload
    return baseProfile;
  }
}
