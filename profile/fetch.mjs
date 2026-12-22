import { readFile, mkdir, writeFile } from 'node:fs/promises'

const token = process.env.GITHUB_TOKEN
if (!token) {
  console.log('No GITHUB_TOKEN. Keeping any cached data, otherwise render will use labeled samples.')
  process.exit(0)
}
const file = (path) => new URL(path, import.meta.url)
const { username } = JSON.parse(await readFile(file('config.json')))
async function graphql(query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  })
  if (!response.ok) throw Error('GitHub returned ' + response.status)
  const { data, errors } = await response.json()
  if (errors || !data) throw Error(JSON.stringify(errors))
  return data
}

const { user } = await graphql(
  `
    query ($login: String!) {
      user(login: $login) {
        followers {
          totalCount
        }
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
                contributionLevel
              }
            }
          }
        }
      }
    }
  `,
  { login: username },
)
const c = user.contributionsCollection
const result = {
  username,
  followers: user.followers.totalCount,
  commits: c.totalCommitContributions,
  prs: c.totalPullRequestContributions,
  issues: c.totalIssueContributions,
  calendar: c.contributionCalendar,
  stars: 0,
  repos: 0,
  languages: {},
}
function addLanguages(page) {
  for (const { node, size } of page.edges)
    result.languages[node.name] = (result.languages[node.name] ?? 0) + size
}
const fields = 'edges { size node { name } } pageInfo { hasNextPage endCursor }'
let cursor = null
do {
  const {
    user: { repositories },
  } = await graphql(
    `query($login:String!, $cursor:String){
    user(login:$login){
      repositories(first:50, after:$cursor, privacy:PUBLIC, ownerAffiliations:[OWNER]){
        nodes { id stargazerCount isFork languages(first:100){${fields}} }
        pageInfo {hasNextPage endCursor}
      }
    }
  }`,
    { login: username, cursor },
  )
  for (const repo of repositories.nodes) {
    result.repos++
    result.stars += repo.stargazerCount
    if (repo.isFork) continue
    let page = repo.languages
    addLanguages(page)
    while (page.pageInfo.hasNextPage) {
      const { node } = await graphql(
        `query($id:ID!, $after:String!){
        node(id:$id){ ... on Repository { languages(first:100,after:$after){${fields}} } }
      }`,
        { id: repo.id, after: page.pageInfo.endCursor },
      )
      page = node.languages
      addLanguages(page)
    }
  }
  cursor = repositories.pageInfo.hasNextPage ? repositories.pageInfo.endCursor : null
} while (cursor)
await mkdir(file('data/'), { recursive: true })
await writeFile(file('data/github.json'), JSON.stringify(result, null, 2) + '\n')
console.log('Saved GitHub data for ' + username)
