import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'dev-dist/**/*',
      'node_modules/**/*',
      'src/**/*',
      'server/**/*',
      'compiler_tools/**/*',
      'blocker_doctor/**/*',
      'gemini_agent/**/*',
      'scripts/**/*',
      'legacy_station1/**/*',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
