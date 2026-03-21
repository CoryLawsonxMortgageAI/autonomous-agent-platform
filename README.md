# Autonomous Agent Platform

A sophisticated multi-agent system for mortgage technology that leverages Claude AI and Kimi 2.5 to automate development, testing, and deployment workflows across monitored repositories.

## Architecture Overview

This platform implements four specialized autonomous agents:

- **CODER** (Claude): Handles code generation, feature implementation, and pull request creation
- **WATCHDOG** (Kimi 2.5): Monitors deployments, analyzes CI/CD failures, and triggers remediation
- **REVIEWER** (Claude): Performs automated code reviews with security and quality checks
- **SCOUT** (Kimi 2.5): Triages issues, prioritizes work, and identifies technical debt

## Monitored Repositories

The platform monitors and manages the following repositories:
- `anthropics/anthropic-sdk-python`
- `anthropics/anthropic-sdk-js`
- `anthropics/anthropic-sdk-java`

## Tech Stack

- **Runtime**: Node.js 22 with TypeScript and ES modules
- **API Framework**: Express with tRPC integration
- **Database**: MySQL with Drizzle ORM
- **AI Models**: Claude 3.5 Sonnet, Kimi 2.5
- **GitHub Integration**: Octokit SDK
- **Deployment**: Vercel (functions) and Railway (scheduler + database)
- **Monitoring**: Pino logger, health checks
- **UI**: React-based dashboard (dashboard.html)

## Installation

```bash
npm install
```

## Environment Variables

Create a `.env` file with:

```
ANTHROPIC_API_KEY=your_key_here
GITHUB_TOKEN=your_token_here
DATABASE_URL=mysql://user:password@host/database
KIMI_API_KEY=your_key_here
NODE_ENV=production
PORT=3000
```

## Running the Platform

```bash
npm run dev      # Development mode
npm run build    # TypeScript compilation
npm start        # Production mode
```

## Deployment

### Railway (Main Platform)
```bash
railway link
railway up
```

### Vercel (Functions)
```bash
vercel deploy
```

## Scheduler Jobs

The platform runs the following scheduled tasks:

- **Agent Polling Loop**: Every 30 seconds, checks for pending tasks and routes them to appropriate agents
- **Heartbeat Check**: Every 5 minutes, verifies all agents are responsive
- **Deployment Monitor**: Every 2 minutes, checks deployment status across repositories
- **Issue Triage**: Every 1 hour, processes new issues and categorizes them

## API Endpoints

- `POST /api/trpc/agent.claim` - Agent task claiming
- `POST /api/trpc/agent.heartbeat` - Agent heartbeat
- `POST /api/trpc/tasks.list` - List pending tasks
- `POST /api/trpc/tasks.create` - Create new tasks
- `POST /api/trpc/orchestrator.pause` - Pause orchestrator
- `POST /api/trpc/orchestrator.resume` - Resume orchestrator

## Dashboard

Access the agent command center at `http://localhost:3000` to:
- Monitor agent status and activity
- View pending and completed tasks
- Track deployment progress
- Manage scheduled jobs

## Testing

```bash
npm test
```

## Contributing

This platform is designed for internal mortgage technology development. Contributions should follow TypeScript strict mode and security best practices.