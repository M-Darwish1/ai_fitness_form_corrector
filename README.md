# AI Fitness Form Corrector 🏋️‍♂️

\<p align="center">   \<strong>An AI-powered fitness coaching system that helps users train smarter through Computer Vision, Machine Learning, and intelligent feedback.\</strong> \</p>

\<p align="center">   \<a href="[https://ai-form-corrector-eui.azurewebsites.net/](https://ai-form-corrector-eui.azurewebsites.net/)">🌐 Live Demo\</a> \</p>

---

## 📌 Project Overview

**AI Fitness Form Corrector** is an AI-powered fitness assistant designed to analyze human exercise movements, evaluate workout technique, count repetitions, track performance, and provide real-time corrective feedback.

The project addresses a common problem in fitness training: people often perform exercises with incorrect technique without realizing it, especially when training without a personal coach.

Our system uses Computer Vision to understand body movement, Machine Learning to recognize exercises, biomechanical rules to detect form mistakes, and an intelligent AI assistant to provide contextual coaching.

The application combines a real-time fitness analysis engine with an AI-powered conversational assistant, workout tracking, progress visualization, and mobile application support.

## 🌐 Live Application

**Try the deployed web application:**

[https://ai-form-corrector-eui.azurewebsites.net/](https://ai-form-corrector-eui.azurewebsites.net/)

The hosted website provides access to the project's web demonstration.

---

## 🎯 Problem Statement

Many people exercise without professional supervision. This can lead to:

- Incorrect exercise techniques.
- Incomplete or incorrectly counted repetitions.
- Poor movement control and inconsistent workout tempo.
- Difficulty identifying mistakes during exercise.
- Limited access to personalized coaching and workout progress analysis.

Traditional workout tracking applications mainly focus on counting repetitions and recording workout statistics. They do not necessarily understand how the exercise is performed.

**Our Solution**

We developed an intelligent fitness coaching system that analyzes movement rather than simply recording workout activity.

It combines pose estimation, exercise recognition, biomechanical form analysis, repetition tracking, and AI-powered feedback to help users understand and improve their exercise technique.

---

## ✨ Main Features

### 1. Computer Vision & Pose Estimation

- Real-time human pose estimation using MediaPipe Pose Landmarker.
- Detection of 33 body landmarks.
- Body keypoint tracking and visibility handling.
- Joint-angle calculation and movement analysis.
- One Euro Filter for reducing landmark jitter.
- Support for webcam and recorded video input.

### 2. Machine Learning & Exercise Recognition

- Automatic exercise recognition from skeleton-based movement features.
- Lightweight NumPy-based Multi-Layer Perceptron (MLP).
- Eight automatically recognized exercise classes.
- Training using synthetic and collected real movement data.
- Confidence-based prediction filtering.
- Temporal voting to improve prediction stability.
- Model evaluation using classification metrics.

**Automatically recognized exercises:**

- Biceps Curl
- Deadlift
- Lunge
- Plank
- Pull-up
- Push-up
- Shoulder Press
- Squat

Bench Press is supported through manual exercise selection because it cannot be reliably distinguished from Push-up using skeleton information alone.

### 3. Exercise Form Analysis

The system evaluates movement technique using exercise-specific biomechanical rules.

Examples of detected movement faults include:

- Insufficient squat or push-up depth.
- Incorrect body alignment.
- Back rounding.
- Knee valgus.
- Excessive movement speed.
- Incorrect elbow positioning.
- Incomplete range of motion.
- Uneven movement patterns.

The form evaluation engine uses explainable rules to identify movement faults and provide understandable feedback.

### 4. Repetition Counting & Movement Tracking

- Automatic repetition counting.
- Finite State Machine (FSM) for tracking exercise phases.
- Movement phase detection: descent, bottom, ascent, and lockout.
- Exercise tempo measurement.
- Time-based tracking for static exercises such as Plank.
- Per-repetition scoring and movement analysis.

### 5. Real-Time Feedback & Voice Coaching

- On-screen corrective feedback.
- Voice-based coaching using Text-to-Speech.
- Prioritized feedback messages.
- Feedback cooldown to avoid repetitive notifications.
- Positive reinforcement for correctly performed repetitions.
- Visual skeleton overlay and movement indicators.

### 6. AI Fitness Assistant (LLM + RAG)

The project includes an intelligent conversational fitness assistant that can answer questions and provide context-aware coaching.

Main capabilities:

- Natural Language Processing and LLM-based conversations.
- Local LLM inference using Ollama.
- Retrieval-Augmented Generation (RAG).
- Knowledge retrieval using BM25, with optional hybrid retrieval.
- Exercise technique and fitness knowledge base.
- Context-aware responses using workout session information and training history.
- Text-based and voice-based interaction.
- Application control through supported assistant actions.

The assistant can use workout information and retrieved knowledge to provide more relevant responses instead of relying only on general language-model knowledge.

### 7. Workout Tracking & Progress Dashboard

- Workout session logging.
- Per-repetition performance scores.
- Exercise tempo and movement statistics.
- Fault frequency tracking.
- Workout history and progress summaries.
- Personal records and estimated one-repetition maximum (e1RM).
- Weekly training volume visualization.
- CSV import and export support.

### 8. Personalization & Integrations

Additional capabilities include:

- Local athlete profiles and preferences.
- Optional Google and Microsoft authentication.
- Google Calendar integration for workout scheduling.
- Guided workout programs.
- Exercise catalogue and coaching knowledge retrieval.
- Optional heart-rate sensor integration through BLE.
- MCP server support for exposing coaching and workout information to compatible AI clients.
---

## ⚙️ System Architecture

The system is organized into interconnected processing layers.

```text
                  CAMERA / VIDEO INPUT
                           |
                           v
                  VIDEO PREPROCESSING
                           |
                           v
                  HUMAN POSE ESTIMATION
                     (MediaPipe)
                           |
                           v
                  33 BODY LANDMARKS
                           |
                           v
                  SKELETON SMOOTHING
                   (One Euro Filter)
                           |
                           v
                   FEATURE EXTRACTION
               (Joint Angles & Movement)
                           |
              +------------+------------+
              |                         |
              v                         v
       EXERCISE CLASSIFIER        MOVEMENT ANALYSIS
          (TinyMLP)              (Biomechanical Rules)
              |                         |
              v                         v
       EXERCISE RECOGNITION       FORM FAULT DETECTION
              |                         |
              +------------+------------+
                           |
                           v
                 REPETITION & PHASE TRACKING
                         (FSM)
                           |
                           v
                   FEEDBACK ENGINE
                           |
              +------------+------------+
              |            |             |
              v            v             v
          VISUAL UI      VOICE       WORKOUT LOG
                       FEEDBACK          |
                                         v
                                  PROGRESS DASHBOARD
```

The AI conversational assistant operates as an additional layer:

```text
              USER TEXT / VOICE INPUT
                         |
                         v
                 SPEECH PROCESSING
                  (Optional Voice)
                         |
                         v
                   LLM ASSISTANT
                         |
              +----------+----------+
              |                     |
              v                     v
          RAG RETRIEVAL        LIVE SESSION CONTEXT
              |                     |
              +----------+----------+
                         |
                         v
                  CONTEXTUAL RESPONSE
                         |
                         v
                 TEXT / VOICE OUTPUT
```

---

## 🧠 Machine Learning Approach

### Exercise Classification Pipeline

The exercise recognition component follows a lightweight supervised learning pipeline.

1. **Data Collection:** Collect labeled exercise movement recordings and generate skeleton-based training windows.
2. **Pose Extraction:** Extract human body landmarks using MediaPipe.
3. **Preprocessing:** Smooth landmark coordinates and handle visibility information.
4. **Feature Engineering:** Extract joint angles and movement-related features.
5. **Window Generation:** Organize sequential movement information into temporal samples.
6. **Model Training:** Train a lightweight Multi-Layer Perceptron.
7. **Evaluation:** Evaluate predictions using held-out samples and classification metrics.
8. **Integration:** Load the trained model into the real-time exercise detection pipeline.

### MLP Architecture

The current exercise classifier uses a compact neural network:

```text
Input Layer       Hidden Layer       Output Layer
  38 Features  ->  32 Neurons   ->    8 Classes
```

- Input: 38-dimensional feature vector.
- Hidden layer: 32 neurons.
- Activation: ReLU.
- Output: 8 exercise classes.
- Output activation: Softmax.

The model is implemented using NumPy, allowing lightweight local inference without requiring a dedicated GPU.

### Training Data

The classifier uses two complementary data sources:

- **Real Training Data:** Movement windows collected from actual exercise recordings.
- **Synthetic Training Data:** Programmatically generated movement samples used to expand training coverage.

The evaluation process also uses reserved real samples to assess performance on real movement data.

### Model Evaluation

The classifier is evaluated using:

- Accuracy.
- Precision.
- Recall.
- F1-score.
- Confusion Matrix.
- Per-class performance analysis.

These metrics measure exercise classification performance, not the overall accuracy of the complete fitness coaching system.

---

## 🏋️ Exercise Analysis & Form Correction

Exercise recognition and form evaluation are separate responsibilities.

| Component            | Responsibility                               |
| -------------------- | -------------------------------------------- |
| MediaPipe Pose       | Detect body landmarks                        |
| Feature Extraction   | Calculate movement features and joint angles |
| TinyMLP              | Recognize the exercise type                  |
| Rule-Based Engine    | Detect exercise form faults                  |
| Finite State Machine | Track exercise phases and repetitions        |
| Feedback Engine      | Prioritize and deliver corrective feedback   |
| Workout Logger       | Store workout performance data               |

The system uses exercise-specific movement rules to evaluate technique.

This hybrid approach combines Machine Learning for exercise recognition with explainable biomechanical rules for form correction.

---

## 🤖 AI Assistant: LLM & RAG

The conversational assistant extends the fitness engine beyond movement tracking.

### Large Language Model

The assistant uses a locally running LLM through Ollama for conversational fitness guidance.

### Retrieval-Augmented Generation

The RAG pipeline retrieves relevant information from the project's knowledge base before generating responses.

Knowledge sources include:

- Exercise technique and form faults.
- Training and workout programming.
- Recovery and basic nutrition guidance.
- Exercise alternatives.
- Exercise catalogue information.

The retrieval layer uses BM25-based search, with optional embedding-based hybrid retrieval.

### Context-Aware Coaching

The assistant can use relevant workout context, including:

- Current exercise and repetition count.
- Recent form faults.
- Workout performance.
- Training history.
- User preferences.

This helps provide responses grounded in available workout information.

---

## 🖥️ User Interface & Application Components

The project includes several application components:

| Component            | Main Responsibility                                              |
| -------------------- | ---------------------------------------------------------------- |
| `pose_coach.py`      | Core Computer Vision, ML, movement analysis, and coaching engine |
| `coach_hud.py`       | Visual workout interface and HUD                                 |
| `coach_dashboard.py` | Workout progress and analytics dashboard                         |
| `coach_chat.py`      | Conversational AI assistant                                      |
| `coach_knowledge.py` | RAG and knowledge retrieval                                      |
| `coach_eval.py`      | AI assistant behavior evaluation                                 |
| `coach_auth.py`      | Optional authentication                                          |
| `coach_profile.py`   | Local user profiles                                              |
| `coach_calendar.py`  | Calendar integration                                             |
| `coach_sensors.py`   | Sensor integration and heart-rate data                           |
| `coach_devices.py`   | Camera, microphone, and device discovery                         |
| `coach_mcp.py`       | Model Context Protocol server                                    |
| `coach_ops.py`       | AI assistant operational diagnostics                             |

---

## 🛠️ Technology Stack

| Area                 | Technologies                                |
| -------------------- | ------------------------------------------- |
| Programming Language | Python                                      |
| Computer Vision      | OpenCV, MediaPipe Pose Landmarker           |
| Machine Learning     | NumPy, Custom MLP Classifier                |
| Numerical Processing | NumPy                                       |
| Data Storage         | JSON, JSONL, SQLite                         |
| Pose Smoothing       | One Euro Filter                             |
| Exercise Analysis    | Joint Angles, Biomechanical Rules, FSM      |
| AI Assistant         | Ollama, Local LLM                           |
| RAG                  | BM25, Optional Embeddings                   |
| Speech Processing    | Text-to-Speech, Optional Speech Recognition |
| Desktop Interface    | Python HUD / OpenCV                         |
| Dashboard            | Python-based Web Dashboard                  |
| iOS                  | SwiftUI, Apple Vision                       |
| Android              | Kotlin, MediaPipe Tasks                     |
| Containerization     | Docker, Docker Compose                      |
| CI/CD                | GitHub Actions                              |
| Container Registry   | GitHub Container Registry (GHCR)            |
| Cloud Demonstration  | Microsoft Azure                             |
| Version Control      | Git & GitHub                                |

---

## ☁️ Deployment & DevOps

The project combines local execution with cloud-based demonstration capabilities.

### Local Deployment

The core fitness analysis engine is designed to run locally.

This allows users to process exercise videos and camera input without depending on a remote inference service.

The local architecture also supports running the LLM through Ollama.


### Microsoft Azure

A hosted web demonstration is available through Microsoft Azure:

**Live Website:**
[https://ai-form-corrector-eui.azurewebsites.net/](https://ai-form-corrector-eui.azurewebsites.net/)

The Azure-hosted web experience provides a publicly accessible demonstration of the project.

Cloud deployment and local inference are treated as separate parts of the architecture. Local workout data and the local LLM are not assumed to be automatically transferred to the hosted website.

---

## 🔮 Future Improvements

Potential future development directions include:

- Increasing exercise and form-fault coverage.
- Improving classification robustness across camera angles and users.
- Expanding real-world training datasets.
- Advanced temporal models such as LSTM, GRU, or ST-GCN for action recognition.
- More advanced movement-quality assessment.
- Improved personalized coaching and workout recommendations.
- Expanded mobile functionality.
- Further optimization for on-device inference.
- Additional sensor and wearable integrations.
- More extensive cloud deployment and monitoring capabilities.

---

## 👥 Team Members

This project is developed by a team of five Computer and Control Systems Engineering students.

| Team Member                                | Primary Responsibility                       |
| ------------------------------------------ | -------------------------------------------- |
| **Mahmoud Mosad Eraky Abou El-Hoda**       | AI & System Architecture Coordination        |
| **Mostafa Darwish Mostafa Darwish**        | Computer Vision & Data Processing            |
| **Mohamed Tarek Mohamed Mohamed**          | Machine Learning & Data Analytics            |
| **Hashem Salah El-Din El-Husseiny Hashem** | Backend, Real-Time Processing & AI Assistant |
| **Islam Ahmed Hosny Ahmed**                | Frontend, MLOps & Cloud Integration          |

### Team Collaboration

The team follows a parallel, cross-functional development approach.

Each member has a primary area of responsibility, while all team members contribute to project milestones, system integration, testing, and technical development.

This approach encourages knowledge sharing and provides experience across the complete AI engineering lifecycle.

---

## 📚 Project Documentation

The repository includes technical documentation covering:

- System Design and Architecture.
- Data Collection and Preparation.
- AI Assistant and RAG.
- Authentication and Security.
- iOS and Android Development.
- Sensor Integration.
- Infrastructure and Deployment.
- AI Assistant Evaluation and LLMOps.

For implementation details, refer to the documentation available in the [`docs/`](docs/) directory.

---

## ⚠️ Disclaimer

AI Fitness Form Corrector is an exercise assistance and educational technology project.

Its feedback is intended to support workout technique awareness and does not replace professional medical advice, physiotherapy, or supervision from a qualified fitness professional.

Computer Vision results may be affected by camera placement, lighting, occlusion, and movement visibility.

---

## 📌 Project Status

**Active Development — Working Prototype and Hosted Web Demonstration**

The project has evolved from an initial Computer Vision prototype into a multi-component fitness coaching platform combining:

- Computer Vision.
- Machine Learning.
- Exercise Form Analysis.
- Real-Time Feedback.
- LLM and RAG.
- Workout Tracking.
- Mobile Development.
- Docker and CI/CD.
- Azure-hosted Web Demonstration.

---

\<p align="center">
&#x20; \<strong>AI Fitness Form Corrector\</strong>\<br>
&#x20; Making fitness training smarter through Computer Vision and Artificial Intelligence.
\</p>
