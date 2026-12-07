---
title: "Jenkins配置使用Docker自动编译"
date: 2018-09-10
updated: 2018-09-10
category: "技术"
tags:
  - "Docker"
  - "CI/CD"
issue: 30
description: "Jenkins配置使用Docker自动编译 1. jenkins介绍，以及相应的好处； 2. 配置jenkins： - jenkins docker本身配置； - 配置jenkins使用docker； - 配置jenkins多worker； 3. 项目编译构建docker化； 4. 配置项目： - 项目..."
---
Jenkins配置使用Docker自动编译

大纲：

1. jenkins介绍，以及相应的好处；
2. 配置jenkins：
    - jenkins docker本身配置；
    - 配置jenkins使用docker；
    - 配置jenkins多worker；
3. 项目编译构建docker化；
4. 配置项目：
    - 项目权限；
    - 触发：github触发，定时触发；
    - 编译部署过程，分情况；
    - 完成之后：发邮件，修改github状态
5. 总结注意点

[View on GitHub](https://github.com/qiwihui/blog/issues/30)
