# Togetherly: Kids’ Safe Collaboration Platform

## 1. Purpose

This document defines the migration of Togetherly from a general-purpose real-time chat and video application into a child-focused, safety-first collaboration platform.

The target product is not an open social network and should not optimize for time spent, message volume, daily return frequency, or popularity. It should provide small, trusted groups where children communicate in order to complete bounded creative, learning, planning, or problem-solving activities.

The central product promise is:

> Togetherly gives kids a safe place to communicate, collaborate, and build something meaningful together—without turning social interaction into an endless attention loop.

This is a product and engineering specification, not a legal or child-safety compliance assessment. Before launch, the team must obtain professional advice covering child privacy, parental consent, school use, data retention, safeguarding, accessibility, and the jurisdictions in which the product will operate.

---

## 2. Product direction

### 2.1 Current product

The existing application is a Slack-like communication product with:

- Clerk authentication
- Stream Chat messaging
- Stream Video calls
- Public and private channels
- Direct messages
- Channel invitations
- Pinned messages
- MongoDB user records
- Inngest user lifecycle synchronization
- Sentry monitoring
- Vercel deployment configuration

### 2.2 Target product

Togetherly becomes a trusted-group collaboration product for children, initially focused on one age range. The recommended starting assumption is ages 9–12, but this must be confirmed before implementation because age affects permissions, language, interface, consent, moderation, and safety policy.

The target product has five defining properties:

1. **Trusted membership**: children communicate only with approved group members.
2. **Purposeful communication**: rooms are organized around missions or activities.
3. **Finite sessions**: activities have a beginning, progress stages, and an ending.
4. **Safety by default**: privacy, moderation, reporting, and adult oversight are core product features.
5. **Healthy engagement**: no infinite feed, streaks, popularity scores, or pressure to remain online.

### 2.3 Non-goals

The initial product will not be:

- An open social network
- A public profile or follower platform
- A random-chat service
- An anonymous messaging platform
- A dating or matchmaking product
- A platform that rewards children for sending more messages
- A platform that continuously records or analyzes every child’s behavior
- A replacement for professional education, therapy, or safeguarding services

---

## 3. Product principles

### 3.1 Safety over growth

The product must not introduce growth mechanics that weaken safety. User acquisition, virality, and engagement targets must not override membership approval, privacy controls, or moderation requirements.

### 3.2 Minimum necessary data

Collect and retain only the information required to provide the service, protect users, operate groups, and satisfy validated obligations. Do not create behavioral or personality profiles of children for marketing or engagement optimization.

### 3.3 Human dignity

The system may identify risk signals, but it must not label a child as “bad,” “unkind,” “toxic,” or “a bully” based on an automated judgment. Safety interventions should focus on the message or behavior, provide a path to repair, and escalate serious matters to trained humans.

### 3.4 Healthy stopping points

Every mission should have a clear completion state. The product should celebrate finishing, reflection, and offline activity rather than prolonged sessions.

### 3.5 Accessibility and multiple ways to participate

Children should be able to contribute through text, selections, drawing, voice, or other age-appropriate methods. The product should not assume that speaking frequently means participating well.

### 3.6 Explainable interventions

When the product blocks, delays, or reviews a message, it should explain the reason in age-appropriate language and offer a safe next action.

---

## 4. Initial personas and permissions

The system should distinguish roles explicitly. A child account must not be treated as a reduced version of an adult account.

### 4.1 Child

Can:

- Join groups after approval
- Participate in assigned missions
- Send messages within permitted groups
- Use approved reactions and collaboration tools
- Report a message or safety concern
- Mute a conversation where allowed
- Leave a session or request help
- Review and complete reflections

Cannot, by default:

- Search the entire user population
- Contact unknown users
- Create unmoderated public groups
- Invite arbitrary users
- Share location information
- Change safety or retention policies
- Disable required moderation controls

### 4.2 Parent or guardian

Can:

- Approve or reject a child’s participation where required
- Review group membership and responsible adults
- Configure approved communication boundaries
- Set quiet hours and optional time windows
- Review serious safety incidents according to policy
- Manage consent and account settings
- Request account or data actions

The guardian experience should not default to reading every ordinary message. It should prioritize safety events, boundaries, and group accountability.

### 4.3 Group leader

A teacher, coach, parent, workshop facilitator, or other approved adult.

Can:

- Create and manage groups
- Invite or approve members
- Create, start, pause, and close missions
- Moderate reports
- Remove or suspend members according to policy
- Configure group permissions
- Review mission completion and high-level participation
- Escalate serious safety events

### 4.4 Safety moderator

A trained internal role with access to safety queues and relevant evidence. This role should be separate from ordinary group leadership where possible.

Can:

- Review reported or AI-flagged content
- Apply temporary restrictions
- Escalate incidents
- Record decisions and reasons
- Correct false positives
- Manage safety policy versions

### 4.5 Platform administrator

Can configure global settings, service health, integrations, and access controls. Administrative access to child content must be audited and limited.

---

## 5. Core user journeys

### 5.1 Account and onboarding

1. An adult starts account creation or accepts an invitation.
2. The system identifies whether the account is an adult, child, group leader, or moderator.
3. The required consent and verification flow is completed for the target jurisdiction and age range.
4. The child profile collects only required fields.
5. The child receives an age-appropriate safety orientation.
6. The child sees only approved groups and active missions.

The onboarding flow must explain:

- Who can see messages
- Who can help if something feels unsafe
- What information should not be shared
- How to report, mute, leave, and ask for help
- When the product may involve an adult moderator

### 5.2 Group creation

1. An approved adult creates a group.
2. The adult enters the group purpose, age range, and expected activity.
3. The system assigns at least one responsible moderator.
4. Members are invited or imported through a controlled process.
5. Required guardian approvals are collected.
6. The group becomes active only when minimum safety requirements are met.

The system should not allow an unmoderated child-created group in the initial product.

### 5.3 Mission participation

1. A group leader selects a mission template or creates a mission.
2. The mission displays a goal, estimated duration, stages, and participation options.
3. Children collaborate through chat, polls, calls, canvas, or other enabled tools.
4. The interface provides optional communication prompts.
5. The group produces an artifact or reaches a decision.
6. The group completes a short reflection.
7. The mission is closed or archived.

### 5.4 Reporting a concern

1. A child selects a safety action from a message, member, or group.
2. The child chooses a simple reason, such as:
   - I feel unsafe
   - Someone is targeting me
   - Someone asked for private information
   - This message is sexual or inappropriate
   - Someone is threatening someone
   - I need an adult
3. The system confirms that the report was received.
4. The child receives immediate controls such as mute, block, leave, or contact help.
5. The report enters the appropriate review queue.
6. A moderator reviews the relevant evidence and records an outcome.
7. The reporter receives an age-appropriate status update where policy permits.

### 5.5 Ending a session

The interface should make completion visible:

- “Mission complete” state
- Saved project or decision
- Short reflection
- Optional offline next step
- Clear exit or quiet mode

The user should never need to keep interacting to preserve a streak or avoid a social penalty.

---

## 6. Mission system

### 6.1 Mission definition

A mission is a finite collaborative activity with a specific purpose.

Each mission should define:

- Title
- Description
- Goal
- Age range
- Estimated duration
- Stages
- Completion criteria
- Required tools
- Optional prompts
- Safety settings
- Owner and group
- Publication status

Example:

```json
{
  "title": "Design a Rain-Proof Playground",
  "goal": "Create a playground that stays fun during heavy rain.",
  "ageRange": "9-12",
  "estimatedMinutes": 20,
  "stages": [
    "brainstorm",
    "compare",
    "design",
    "reflect"
  ],
  "requiredTools": ["chat", "poll", "canvas"],
  "status": "draft"
}
```

### 6.2 Mission categories

Initial categories:

- Creative storytelling
- Logic and puzzles
- Planning and decision-making
- Design and invention
- Perspective-taking
- Communication practice
- Offline collaboration

### 6.3 Mission lifecycle

```text
Draft → Approved → Scheduled → Active → Completed → Archived
                         ↘ Paused
```

Only authorized group leaders or platform-approved templates may create active missions in the initial release.

### 6.4 Mission stages

Stages should prevent a group from getting lost and provide natural pacing:

- Brief: understand the challenge
- Brainstorm: contribute without immediate judgment
- Compare: identify strengths and concerns
- Decide: vote or reach consensus
- Create: produce the artifact
- Reflect: review what worked and what was difficult

### 6.5 Mission success

Success is group completion, not individual ranking. The system may track whether children had opportunities to participate, but it should not publicly rank them by activity.

---

## 7. Kind communication system

The system should support healthy communication without trying to determine whether a child is inherently kind.

### 7.1 Communication tools

Use reactions that communicate understanding or next steps instead of popularity:

- Good idea
- I agree
- I have a question
- I need help
- Thank you
- I understand
- Let’s include another idea

### 7.2 Optional prompts

During disagreement, the system may offer:

- “What part do you disagree with?”
- “Can you explain why?”
- “Is there another option?”
- “Would you like to take a short break?”
- “Who has not shared yet?”

Prompts must be optional and should not pressure quiet children to speak.

### 7.3 Pre-send intervention

For a message with a possible insult or exclusion signal, the system may display:

> “This could come across as hurtful. Would you like to review it?”

Actions:

- Edit
- Send anyway
- Ask for help
- Cancel

The system must not silently rewrite the message.

### 7.4 Repair flow

After a message is sent, the sender may:

- Edit, where permitted
- Clarify
- Send an apology
- Explain intent
- Ask a moderator for help

Repair should be normal and should not require a forced apology or public confession.

---

## 8. Safety and moderation architecture

### 8.1 Safety model

Safety should use multiple signals:

1. Deterministic rules for obvious privacy and security risks.
2. Automated classification for possible harm categories.
3. User reports.
4. Repeated-behavior and conversation-pattern analysis.
5. Trained human review for serious or ambiguous cases.

AI is an assistant to the safety process, not an autonomous judge of children.

### 8.2 Message analysis flow

```text
Child presses Send
        ↓
Privacy and obvious-risk checks
        ↓
Optional safety classification
        ↓
Policy decision
        ├─ Send normally
        ├─ Show review prompt
        ├─ Block and explain
        ├─ Send with a safety flag
        └─ Restrict and escalate
        ↓
Stream Chat delivery
        ↓
Post-send pattern monitoring and reports
```

The product should not analyze every keystroke. Analysis should occur on send, on report, or when a limited pattern threshold is reached.

### 8.3 Safety categories

The initial policy should define categories separately:

- Personal information
- Unknown external contact or off-platform migration
- Insult or humiliation
- Repeated harassment
- Exclusion or coordinated targeting
- Threat or intimidation
- Sexual or exploitative behavior
- Self-harm or immediate danger
- Spam or malicious links
- Ordinary disagreement

“Unkindness” should not be a single catch-all label.

### 8.4 Intervention levels

| Level | Example | Action |
|---|---|---|
| Informational | Mildly sharp wording | Optional review prompt |
| Low risk | Possible insult or exclusion | Edit prompt, easy report access |
| Medium risk | Repeated targeting | Temporary interaction limits and moderator review |
| High risk | Credible threat, exploitation, serious privacy issue | Restrict, preserve relevant evidence, urgent human review |
| Emergency | Immediate danger | Follow documented crisis and safeguarding procedure |

Thresholds must be defined by policy, tested on representative examples, and reviewed regularly.

### 8.5 Human review requirements

Human reviewers need:

- Relevant limited context
- Reporter’s reason
- Automated signals and confidence
- Prior related incidents, if necessary
- Group and age context
- Clear action guidelines
- An audit log
- A way to correct false positives

Reviewers should not have unrestricted access to all child communications.

### 8.6 Privacy requirements for moderation

- Do not use moderation data for advertising.
- Do not create permanent behavioral profiles.
- Retain only relevant evidence for defined periods.
- Restrict access by role.
- Log administrative access.
- Encrypt data in transit and at rest.
- Document any external moderation provider.
- Provide appropriate guardian and user notices.
- Do not send more message content to external services than necessary.

---

## 9. Account, membership, and trust model

### 9.1 Trusted circles

Replace open discovery and unrestricted direct messages with trusted relationships:

- Group membership is explicit.
- Group membership has an approver.
- Invitations expire.
- Membership changes are logged.
- Children cannot silently add unknown users.
- DMs are disabled or restricted until the relationship is approved.

### 9.2 Adult accountability

Every active group must have:

- At least one responsible adult
- A backup moderator or escalation path
- A visible way for children to ask for help
- Defined group rules
- A process for handling reports

### 9.3 Identity and profile data

Use the minimum profile data needed for recognition within a group. Avoid public usernames that reveal full names, school names, birth dates, addresses, or locations.

---

## 10. Technical architecture target

### 10.1 Existing stack to retain initially

- React and Vite frontend
- Express backend
- Clerk authentication
- Stream Chat
- Stream Video
- MongoDB and Mongoose
- Inngest for asynchronous workflows
- Sentry for application monitoring
- Vercel deployment

### 10.2 Services to add

The migration should add application-owned services around the existing Stream integration:

- Group service
- Membership and approval service
- Mission service
- Moderation service
- Reporting service
- Guardian settings service
- Audit-event service

### 10.3 Proposed backend modules

```text
backend/src/
├── config/
├── controllers/
│   ├── auth.controller.js
│   ├── groups.controller.js
│   ├── missions.controller.js
│   ├── moderation.controller.js
│   ├── reports.controller.js
│   └── guardians.controller.js
├── middlewares/
│   ├── auth.middleware.js
│   ├── role.middleware.js
│   ├── group-access.middleware.js
│   └── rate-limit.middleware.js
├── models/
│   ├── user.model.js
│   ├── group.model.js
│   ├── membership.model.js
│   ├── mission.model.js
│   ├── report.model.js
│   ├── moderation-event.model.js
│   └── consent-record.model.js
├── services/
│   ├── group.service.js
│   ├── mission.service.js
│   ├── moderation.service.js
│   ├── report.service.js
│   └── audit.service.js
└── routes/
```

### 10.4 Proposed frontend areas

```text
frontend/src/
├── pages/
│   ├── ChildHomePage.jsx
│   ├── MissionPage.jsx
│   ├── GroupPage.jsx
│   ├── GuardianDashboard.jsx
│   ├── LeaderDashboard.jsx
│   ├── SafetyCenter.jsx
│   └── ModerationQueue.jsx
├── components/
│   ├── MissionCard.jsx
│   ├── MissionStage.jsx
│   ├── GroupMembers.jsx
│   ├── SafetyPrompt.jsx
│   ├── ReportModal.jsx
│   ├── ReflectionForm.jsx
│   └── QuietHoursBanner.jsx
├── hooks/
│   ├── useGroupAccess.js
│   ├── useMission.js
│   ├── useSafetyCheck.js
│   └── useQuietHours.js
└── lib/
```

---

## 11. Initial data model

### 11.1 User

Fields should include only what is necessary:

- `id`
- `clerkId`
- `role`
- `displayName`
- `image`
- `ageBand` or age-policy metadata, if required
- `guardianStatus`
- `safetyStatus`
- `createdAt`
- `updatedAt`

Do not store a child’s exact birth date unless there is a validated reason.

### 11.2 Group

- `id`
- `name`
- `purpose`
- `ageBand`
- `ownerId`
- `moderatorIds`
- `membershipPolicy`
- `communicationPolicy`
- `status`
- `createdAt`
- `updatedAt`

### 11.3 Membership

- `groupId`
- `userId`
- `role`
- `status`: pending, approved, active, suspended, removed
- `approvedBy`
- `approvedAt`
- `createdAt`

### 11.4 Mission

- `groupId`
- `createdBy`
- `templateId`
- `title`
- `description`
- `goal`
- `ageBand`
- `estimatedMinutes`
- `stages`
- `currentStage`
- `status`
- `completionArtifact`
- `completedAt`
- `createdAt`

### 11.5 Report

- `reporterId`
- `groupId`
- `messageId` or target reference
- `category`
- `description`, if supplied
- `status`
- `priority`
- `assignedModeratorId`
- `resolution`
- `createdAt`
- `resolvedAt`

Avoid storing unnecessary copies of the entire conversation in every report.

### 11.6 Moderation event

- `eventType`
- `targetType`
- `targetId`
- `category`
- `confidence`, if automated
- `action`
- `policyVersion`
- `reviewerId`
- `reason`
- `createdAt`

Moderation decisions must be auditable without creating a permanent judgment about the child.

---

## 12. API outline

The current backend exposes only a Stream token route. The target API should be expanded gradually.

### Authentication and profile

```text
GET    /api/me
PATCH  /api/me/settings
GET    /api/me/safety-status
```

### Groups

```text
POST   /api/groups
GET    /api/groups
GET    /api/groups/:groupId
POST   /api/groups/:groupId/invitations
POST   /api/groups/:groupId/members/:userId/approve
POST   /api/groups/:groupId/members/:userId/suspend
DELETE /api/groups/:groupId/members/:userId
```

### Missions

```text
POST   /api/groups/:groupId/missions
GET    /api/groups/:groupId/missions
GET    /api/missions/:missionId
POST   /api/missions/:missionId/start
POST   /api/missions/:missionId/stages/:stageId/complete
POST   /api/missions/:missionId/complete
POST   /api/missions/:missionId/reflection
```

### Safety

```text
POST   /api/moderation/check-message
POST   /api/reports
GET    /api/reports/:reportId
POST   /api/reports/:reportId/resolve
POST   /api/safety/block
POST   /api/safety/mute
POST   /api/safety/request-help
```

The moderation endpoint must be authorized, rate-limited, observable, and designed so that clients cannot bypass group permissions by calling Stream directly.

---

## 13. Migration strategy from the current project

The migration should be incremental. Do not attempt to rebuild the entire product, moderation system, guardian experience, and mission library in one step.

### Phase 0: Product and safety decisions

Deliverables:

- Confirm starting age range.
- Confirm initial launch country or countries.
- Define adult roles and group ownership.
- Define approved membership model.
- Define whether DMs are disabled, restricted, or enabled only for approved relationships.
- Define the first mission categories.
- Define the first safety categories and escalation policies.
- Review privacy, consent, safeguarding, accessibility, and data-retention requirements with qualified professionals.

Exit criteria:

- Written product principles approved.
- Written safety policy approved.
- No unresolved decision that changes the fundamental trust model.

### Phase 1: Clean up the existing foundation

Deliverables:

- Fix frontend lint errors.
- Resolve the README and environment-variable mismatch.
- Confirm local development and production environment configuration.
- Separate Stream chat token generation from future group authorization.
- Add backend request validation and rate limiting.
- Add consistent error handling and audit logging foundations.
- Remove unused code and stale API claims.

Exit criteria:

- Frontend lint passes.
- Frontend production build passes.
- Backend starts successfully with documented environment variables.
- Existing authentication and Stream connection still work.

### Phase 2: Introduce trusted groups

Deliverables:

- Add group, membership, and role models.
- Add adult group creation.
- Add invitation and approval flow.
- Add membership checks before accessing a Stream channel.
- Restrict or remove unrestricted user search.
- Replace open DM creation with approved relationship checks.
- Add group owner and moderator controls.

Exit criteria:

- A child cannot join a group without approval.
- A child cannot message an unknown user.
- A removed or suspended member loses access promptly.
- Membership actions are logged.

### Phase 3: Introduce missions

Deliverables:

- Add mission model and lifecycle.
- Add mission templates.
- Convert channels into mission rooms where appropriate.
- Add stage progress.
- Add polls or structured decisions.
- Add mission completion and reflection.
- Add finite-session UI and quiet exit states.

Exit criteria:

- A group leader can launch a mission.
- Children can complete it together.
- The mission produces a saved artifact or decision.
- The mission can be closed and archived.
- No feature requires extended engagement to receive a reward.

### Phase 4: Safety center and reporting

Deliverables:

- Add report and safety-event models.
- Add report flow from messages and user profiles.
- Add mute, block, leave, and request-help actions.
- Add group leader moderation queue.
- Add platform safety queue for escalated cases.
- Add relevant audit events.
- Add safety education during onboarding.

Exit criteria:

- A child can report in no more than a few clear steps.
- A moderator can see enough context to act.
- Serious reports are prioritized.
- Safety actions are tested for unauthorized access.

### Phase 5: Guardian and adult experiences

Deliverables:

- Add guardian settings.
- Add consent and approval records where required.
- Add quiet hours.
- Add high-level activity and safety summaries.
- Add group leader dashboard.
- Add adult escalation workflows.

Exit criteria:

- Guardians can understand group access and safety boundaries.
- Group leaders can operate without using administrative tools.
- Child content visibility is limited by role and policy.

### Phase 6: Moderation assistance

Deliverables:

- Add deterministic privacy detectors.
- Add message review endpoint.
- Add narrowly scoped classification for safety categories.
- Add pre-send review prompts for low- and medium-confidence cases.
- Add post-send pattern detection for repeated behavior.
- Add human review and correction workflows.

Exit criteria:

- Automated systems only take approved, proportionate actions.
- False positives can be corrected.
- Serious cases always have a human-review path.
- Moderation data is access-controlled and retained according to policy.

### Phase 7: Pilot and evaluation

Deliverables:

- Run a closed pilot with approved groups.
- Gather feedback from children, guardians, and group leaders.
- Test mission completion and communication quality.
- Measure safety-report handling.
- Review false positives and false negatives.
- Audit whether the product creates pressure to return or remain online.

Exit criteria:

- Pilot safety issues have documented mitigations.
- Group leaders can resolve ordinary incidents.
- Children understand how to get help.
- The team has evidence that missions are useful and not merely another chat room.

---

## 14. Recommended MVP scope

The first usable target should be deliberately narrow:

### Included

- One age band
- Adult-created groups
- Approved membership
- Text chat within groups
- Mission templates
- Mission stages
- Polls
- Basic supportive reactions
- Mission completion and reflection
- Report, mute, block, leave, and request-help flows
- Group leader moderation
- Quiet hours
- Basic privacy checks
- Basic guardian settings

### Deferred

- Open public discovery
- Unrestricted DMs
- User-generated public groups
- Advanced AI behavior analysis
- Large-scale content marketplace
- Public profiles
- Leaderboards
- Streaks
- Advertising
- Complex recommendation algorithms
- Broad cross-group social graphs

---

## 15. Security and privacy requirements

At minimum:

- Validate all authorization on the backend.
- Do not rely on frontend route hiding for access control.
- Verify group membership before issuing or using channel access.
- Use least-privilege roles.
- Rate-limit invitations, reports, messages, and moderation endpoints.
- Validate and sanitize user-generated content.
- Protect webhooks and background-job endpoints.
- Keep secrets server-side.
- Audit administrative and moderator access.
- Encrypt sensitive data in transit and at rest.
- Define retention and deletion behavior before launch.
- Provide account deletion and data-request workflows appropriate to the target market.
- Test unauthorized access between groups.
- Test suspended and removed users.
- Test report confidentiality.
- Test accidental exposure through Stream channel metadata.

Child accounts require additional threat modeling for grooming, impersonation, coercion, doxxing, image sharing, link sharing, and adult-user abuse.

---

## 16. Testing strategy

### 16.1 Product tests

- Child joins approved group.
- Child is denied access to unapproved group.
- Adult creates and closes a mission.
- Group completes a mission.
- Mission can be paused and resumed safely.
- Child reports a message.
- Moderator resolves a report.
- Child leaves a group.
- Suspended child loses access.
- Quiet hours prevent unnecessary notifications.

### 16.2 Safety tests

Use carefully reviewed test examples for:

- Ordinary disagreement
- Playful teasing
- Insults
- Repeated harassment
- Threats
- Personal-information sharing
- Off-platform contact requests
- Sexual or exploitative language
- Self-harm signals
- False positives and ambiguous language

The test set must include different dialects, accessibility needs, spelling variations, and age-appropriate language. It should not assume that adult communication styles represent children’s communication.

### 16.3 Security tests

- Cross-group data access
- Role escalation
- Invitation replay
- Expired invitation use
- Stream channel access bypass
- Report visibility
- Moderator access scope
- Rate-limit bypass
- Webhook authentication
- Sensitive data in logs

### 16.4 Anti-addiction review

Before every major release, review:

- Notification frequency
- Urgency language
- Rewards and unlocks
- Session length
- Whether children can stop easily
- Whether the product creates fear of missing out
- Whether social pressure is being introduced accidentally

---

## 17. Success measures

Do not use time spent or daily active use as the primary product goal.

Better measures include:

- Percentage of missions completed
- Percentage of completed missions with a saved artifact
- Group leader satisfaction
- Child-reported sense of safety
- Child-reported sense of belonging
- Successful conflict repairs
- Report response time
- Serious report escalation accuracy
- False-positive moderation rate
- Percentage of sessions ending naturally
- Guardian understanding of controls
- Number of children who can explain how to get help

Safety metrics should never be hidden because they make engagement numbers look worse.

---

## 18. Decisions still required

The following decisions must be made before implementation begins in earnest:

1. What exact age range is the first release for?
2. Which country or countries are in scope?
3. Is the first customer a family, school, club, or organization?
4. Who creates groups and verifies adult leaders?
5. Are direct messages disabled in the first release?
6. Can children create missions, or only adults?
7. Are video calls enabled in the MVP?
8. What content types are allowed: text, images, links, voice, files?
9. What is the guardian visibility model?
10. What is the human moderation capacity and response target?
11. What happens when a group leader is unavailable?
12. Which external moderation services, if any, are acceptable?
13. What data must be retained, for how long, and who can access it?
14. What is the emergency and safeguarding escalation procedure?

These are product and safety decisions, not merely implementation details.

---

## 19. First implementation backlog

Recommended order after the decisions above:

1. Fix existing frontend lint failures and configuration mismatches.
2. Add backend role and permission primitives.
3. Add group and membership models.
4. Enforce group membership before Stream access.
5. Replace unrestricted user discovery and DMs.
6. Add mission models and one hard-coded mission template.
7. Add mission stages and completion state.
8. Add basic report, mute, block, leave, and request-help flows.
9. Add group leader moderation view.
10. Add quiet hours and notification boundaries.
11. Add guardian settings and approval records.
12. Add privacy detectors for obvious personal information.
13. Add narrow AI-assisted moderation only after the manual safety workflow works.
14. Test with a closed pilot.
15. Expand mission library and collaboration tools based on evidence.

The next engineering milestone should be a thin vertical slice:

> One verified adult creates one approved group, launches one finite mission, three children complete it through chat and a poll, one child can report a concern, and the adult can review and resolve that report.

If this vertical slice is safe, understandable, and enjoyable, the rest of the product can grow around it.
