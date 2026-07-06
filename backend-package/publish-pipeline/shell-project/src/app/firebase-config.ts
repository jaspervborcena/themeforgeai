// Development Firebase Config
// For production, this is replaced by publish.ts with actual project credentials
// For local development, we use the Firebase Emulator
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDevelopmentKeyForLocalTesting",
  authDomain: "localhost",
  projectId: "demo-no-project",
  storageBucket: "demo-no-project.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef123456",
};

// Check if we're in a browser and connect to emulator if available
if (typeof window !== 'undefined') {
  (window as any).__FIREBASE_DEFAULTS__ = {
    projectId: 'demo-no-project',
    emulatorHosts: {
      'firebaseio.com': ['localhost', 9000],
      'firestore.googleapis.com': ['localhost', 8080],
    },
  };
}
