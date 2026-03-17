#!/bin/bash

# Cleanup script for kmm-tech-scraper
# Run this before pushing to GitHub

echo "🧹 Cleaning up project..."

# Remove build artifacts
rm -rf dist/
echo "✓ Removed dist/"

# Remove node_modules (will be installed fresh)
rm -rf node_modules/
echo "✓ Removed node_modules/"

# Remove unnecessary files
rm -f test-manual.ts
rm -f kmm-tech-submission.zip
echo "✓ Removed temporary files"

# Remove npm logs
rm -f npm-debug.log*
rm -f yarn-error.log*
echo "✓ Removed logs"

echo ""
echo "✅ Cleanup complete!"
echo ""
echo "Next steps:"
echo "  git init"
echo "  git add ."
echo "  git commit -m 'Initial commit: Business info scraper'"
echo "  git branch -M main"
echo "  git remote add origin https://github.com/YOUR_USERNAME/kmm-tech-scraper.git"
echo "  git push -u origin main"