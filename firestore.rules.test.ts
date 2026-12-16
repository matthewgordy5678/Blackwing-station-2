import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const BLUEPRINT = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf8')) as {
  entities: Record<string, { required: string[]; properties: Record<string, { maxLength?: number; pattern?: string; enum?: string[] }> }>;
  firestore: Record<string, { schema: { $ref: string } }>;
};

const RULES_PATH = fs.existsSync(path.join(ROOT, 'firestore.rules'))
  ? path.join(ROOT, 'firestore.rules')
  : path.join(ROOT, 'DRAFT_firestore.rules');
const RULES = fs.readFileSync(RULES_PATH, 'utf8');

test('Firestore rules enforce default-deny catch-all, verified email gate, and all blueprint collections', () => {
  assert.match(RULES, /rules_version\s*=\s*'2'/);
  assert.match(RULES, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(RULES, /request\.auth\.token\.email_verified == true/);
  assert.match(RULES, /matthewgordy5678@gmail\.com/);

  // Verify every collection defined in firebase-blueprint.json has an explicit match block
  for (const collectionPath of Object.keys(BLUEPRINT.firestore)) {
    const leafSegment = collectionPath.split('/').slice(-2).join('/');
    assert.ok(
      RULES.includes(`match /${leafSegment}`),
      `Missing match block for blueprint path ${collectionPath} (${leafSegment})`,
    );
  }
});

test('Firestore rules pass Dirty Dozen red-team static invariants', () => {
  // 1. No blanket isSignedIn() list rules
  assert.doesNotMatch(RULES, /allow list:\s*if\s*isSignedIn\(\)\s*;/);
  // 2. Every allow list evaluates resource.data scope (ownerId, ownerEmail, or primary workspaceId)
  const listRules = RULES.match(/allow list:[^;]+;/g) ?? [];
  assert.ok(listRules.length >= 7);
  for (const rule of listRules) {
    if (rule.includes('if false')) continue;
    assert.match(
      rule,
      /resource\.data\.(ownerId == request\.auth\.uid|ownerEmail == 'matthewgordy5678@gmail\.com'|workspaceId == 'primary')/,
    );
  }
  // 3. Every subcollection create enforces Master Gate parentWorkspaceExists or sharedWorkspaceExists
  assert.ok((RULES.match(/parentWorkspaceExists\(ownerUid\)/g) ?? []).length >= 7);
  assert.ok((RULES.match(/sharedWorkspaceExists\(workspaceId\)/g) ?? []).length >= 3);
  // 4. Every update enforces affectedKeys().hasOnly(...) and immutable createdAt
  assert.ok((RULES.match(/incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/g) ?? []).length >= 7);
  assert.ok((RULES.match(/incoming\(\)\.createdAt == existing\(\)\.createdAt/g) ?? []).length >= 7);
  assert.ok((RULES.match(/incoming\(\)\.ownerId == existing\(\)\.ownerId/g) ?? []).length >= 4);
  // 5. Strict server timestamps on create/update
  assert.ok((RULES.match(/incoming\(\)\.createdAt == request\.time/g) ?? []).length >= 9);
  assert.ok((RULES.match(/incoming\(\)\.updatedAt == request\.time/g) ?? []).length >= 7);
  // 6. History, activity logs & AI mesh messages are strictly append-only (no update/delete)
  assert.match(RULES, /match \/projectHistory\/\{entryId\}[\s\S]*allow update, delete: if false;/);
  assert.match(RULES, /match \/activityLog\/\{activityId\}[\s\S]*allow update, delete: if false;/);
  assert.match(RULES, /match \/aiMeshMessages\/\{messageId\}[\s\S]*allow update, delete: if false;/);
  // 7. Admin doc is never client-writable & collaborator allowlist is Owner-only write + zero cross-user PII listing
  assert.match(RULES, /match \/admins\/\{adminUid\}[\s\S]*allow list, create, update, delete: if false;/);
  assert.match(RULES, /match \/station2Access\/\{emailId\}[\s\S]*allow list: if isAdmin\(\)/);
  assert.match(RULES, /request\.auth\.token\.email\.lower\(\) == emailId/);
  assert.match(RULES, /data\.actorEmail == request\.auth\.token\.email\.lower\(\)/);
  assert.match(RULES, /data\.postedByEmail == request\.auth\.token\.email\.lower\(\)/);
  // 8. Blueprint size limits verbatim reflected in rules
  assert.ok(RULES.includes('data.notes.size() <= 2000'));
  assert.ok(RULES.includes('data.title.size() <= 240'));
  assert.ok(RULES.includes('data.summary.size() <= 1000'));
  // 9. Subcollection get rules safely handle non-existent docs (resource == null) while preserving scope check
  assert.equal(
    (RULES.match(/\(resource == null \|\| existing\(\)\.ownerId == request\.auth\.uid\)/g) ?? []).length,
    4,
  );
  assert.equal(
    (RULES.match(/\(resource == null \|\| existing\(\)\.workspaceId == 'primary'\)/g) ?? []).length,
    3,
  );
});
