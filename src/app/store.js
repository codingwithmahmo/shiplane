// In-memory data store for the MVP: projects and their deployments.
// A real product would use a database; an in-memory store keeps the MVP focused on DevOps.
const crypto = require('node:crypto');

const PIPELINE_STEPS = ['clone', 'build', 'test', 'scan', 'push', 'deploy'];

function shortSha() {
  return crypto.randomBytes(4).toString('hex').slice(0, 7);
}

function createStore() {
  const projects = new Map();
  const deployments = [];
  let projectSeq = 0;
  let deploySeq = 0;

  function addProject({ name, repo, branch = 'main' }) {
    if (!name || typeof name !== 'string' || !name.trim()) {
      throw new ValidationError('name is required');
    }
    if (!repo || typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo.trim())) {
      throw new ValidationError('repo must look like owner/name');
    }
    const project = {
      id: String(++projectSeq),
      name: name.trim().slice(0, 60),
      repo: repo.trim(),
      branch: String(branch || 'main').trim().slice(0, 60),
      createdAt: new Date().toISOString(),
      currentDeploymentId: null,
    };
    projects.set(project.id, project);
    return project;
  }

  function listProjects() {
    return [...projects.values()];
  }

  function getProject(id) {
    return projects.get(String(id)) || null;
  }

  function deploy(projectId, { commit, trigger = 'manual' } = {}) {
    const project = getProject(projectId);
    if (!project) return null;
    const deployment = {
      id: String(++deploySeq),
      projectId: project.id,
      project: project.name,
      commit: commit || shortSha(),
      trigger,
      steps: PIPELINE_STEPS.map((name) => ({ name, status: 'passed' })),
      status: 'live',
      createdAt: new Date().toISOString(),
    };
    // The previous live deployment of this project becomes superseded.
    for (const d of deployments) {
      if (d.projectId === project.id && d.status === 'live') d.status = 'superseded';
    }
    deployments.unshift(deployment);
    project.currentDeploymentId = deployment.id;
    return deployment;
  }

  function rollback(projectId) {
    const project = getProject(projectId);
    if (!project) return null;
    const history = deployments.filter((d) => d.projectId === project.id);
    const current = history.find((d) => d.status === 'live');
    const previous = history.find((d) => d.status === 'superseded');
    if (!current || !previous) {
      throw new ValidationError('nothing to roll back to');
    }
    current.status = 'rolled-back';
    previous.status = 'live';
    project.currentDeploymentId = previous.id;
    return previous;
  }

  function listDeployments({ projectId } = {}) {
    return projectId ? deployments.filter((d) => d.projectId === String(projectId)) : [...deployments];
  }

  return { addProject, listProjects, getProject, deploy, rollback, listDeployments };
}

class ValidationError extends Error {}

module.exports = { createStore, ValidationError, PIPELINE_STEPS };
