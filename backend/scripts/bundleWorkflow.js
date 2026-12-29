const fs = require('fs');
const path = require('path');
const { bundleWorkflowCode } = require('@temporalio/worker');

async function main() {
  const outputPath = path.join(__dirname, '..', 'dist', 'workflow-bundle.js');
  const { code } = await bundleWorkflowCode({
    workflowsPath: require.resolve(path.join(__dirname, '..', 'dist', 'temporal', 'workflows.js'))
  });
  fs.writeFileSync(outputPath, code, 'utf8');
  console.log(`Bundled workflow to ${outputPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
