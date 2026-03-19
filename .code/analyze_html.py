import re

content = open(r'c:\Users\kjhti\OneDrive\바탕 화면\새 폴더\.code\RAM Analyzer.html', encoding='utf-8', errors='ignore').read()
head_end = content.rfind('</head>')
head = content[:head_end]

# Get all script src tags in head
all_scripts_src = re.findall(r'<script[^>]+src=[^>]+>', head)
print('Script srcs in head:')
for s in all_scripts_src:
    print(' ', s[:120])
print()

# Get link tags
links = re.findall(r'<link[^>]+>', head)
print('Link tags:')
for l in links:
    print(' ', l[:200])
