# AI Form Corrector

| Folder | Contents |
| --- | --- |
| `Website/` | FastAPI backend, React and TypeScript source, the deployed frontend build, exercise and pose models, and a portable web launcher. |
| `Android/` | Android Gradle project, mobile navigation, camera and microphone permissions, app links, and the public Digital Asset Links file. |
| `Releases/` | Signed Android APK 1.0.2 and the ZIP used to deploy the current website to Azure. |

The [live website](https://ai-form-corrector-eui.azurewebsites.net) and the [Android download](https://appdrop.app/d/aqmcw7fvvd) use the same backend. Chat remembers context for the current conversation. Workout data is separate from chat memory.

## Run the website with Docker

From the project folder, run the web container and local Ollama:

```sh
docker compose --profile local-model up --build -d
docker compose exec ollama ollama pull llama3.2:1b
```

Open `http://localhost:8000`. Docker uses the included frontend build.

To use Azure OpenAI, set `COACH_LLM_BASE_URL` to your Azure OpenAI-compatible endpoint ending in `/openai/v1`, `COACH_LLM_MODEL` to the deployment name, and `COACH_LLM_API_KEY` to the key. Set them in your shell or in a local `.env` next to `compose.yaml`. Then run `docker compose up --build -d`. To use local Ollama as a fallback, also set `COACH_LLM_FALLBACK_URL=http://ollama:11434/v1` and start the `local-model` profile with the model pulled as above.

The existing Azure deployment has its own startup and model configuration. The Docker launcher provides a portable Azure OpenAI and Ollama setup. Azure credentials, private signing material, and live user data are kept separately from these project files.

## Edit the frontend

From `Website/web/frontend`, run `npm ci` and `npm run build`. The build writes to `dist/`. Rebuild the Docker image to serve those changes.

## Build Android

Use Android Studio or Gradle 8.11.1 with JDK 17, Android SDK Platform 36 and Build Tools 35.0.0. Open `Android/` in Android Studio or run `gradle :app:assembleDebug` there. The project targets the existing Azure hostname. For a different host, update `MainActivity.java`, the manifest, `strings.xml`, and the shortcut URLs. To publish an in-place update to the existing APK, sign it with the original key from your private signing storage.
